import {
  APIError,
  AuthenticationError,
  DeepHistoryUnavailableError,
  NetworkError,
  NotFoundError,
  RateLimitError,
  SentiSenseError,
  TemporarilyUnavailableError,
  type ErrorBody,
} from "./errors.js";
import { withPublicIds } from "./entityIds.js";
import { removedError } from "./removed.js";
import { Analyst } from "./resources/analyst.js";
import { Calendar } from "./resources/calendar.js";
import { Documents } from "./resources/documents.js";
import { Earnings } from "./resources/earnings.js";
import { EntityMetrics } from "./resources/entityMetrics.js";
import { Etfs } from "./resources/etfs.js";
import { Insider } from "./resources/insider.js";
import { Politicians } from "./resources/politicians.js";
import { Insights } from "./resources/insights.js";
import { Institutional } from "./resources/institutional.js";
import { Pulse } from "./resources/pulse.js";
import { Ontology } from "./resources/ontology.js";
import { MarketMoodResource } from "./resources/marketMood.js";
import { MarketSummaryResource } from "./resources/marketSummary.js";
import { NewsSignals } from "./resources/newsSignals.js";
import { Options } from "./resources/options.js";
import { Screener } from "./resources/screener.js";
import { Stocks } from "./resources/stocks.js";
import { Indexes } from "./resources/indexes.js";
import { Trackers } from "./resources/trackers.js";
import type { FetchFunction, SentiSenseOptions } from "./types.js";
import { VERSION } from "./version.js";

const DEFAULT_BASE_URL = "https://app.sentisense.ai";
const DEFAULT_TIMEOUT = 30_000;
const DEFAULT_MAX_RETRIES = 3;
const BASE_DELAY_MS = 1_000;
const MAX_DELAY_MS = 60_000;
// Used when a 202 arrives without a usable Retry-After header.
const DEEP_HISTORY_FALLBACK_WAIT_S = 3;

// Upper bounds on any server-supplied Retry-After. Rate limiting gets the longer ceiling
// because a genuine limit window is legitimately minutes, while a deep-history warm-up is
// seconds. Without a ceiling an oversized header value strands the caller indefinitely.
const MAX_DEEP_HISTORY_WAIT_S = 30;
const MAX_RATE_LIMIT_WAIT_S = 120;
const RATE_LIMIT_FALLBACK_WAIT_S = 60;

// Error codes of the 429s that no wait inside this process can clear: the monthly allowance
// (resets next month) and the daily cap of a temporary key from `sentisense init` (lifts at
// 00:00 UTC, or when the key is kept). Retrying either only stalls the caller.
const NON_RETRYABLE_429_CODES = new Set(["quota_exceeded", "key_limit_reached"]);

/**
 * Whether a 429 is an allowance rather than the per-minute limit. Reads a clone so the
 * original body is still there for the error. A body that is not JSON, or has no error
 * code, answers false and keeps the normal retry behaviour.
 */
async function isAllowanceExhausted(response: Response): Promise<boolean> {
  try {
    const body = (await response.clone().json()) as { error?: unknown } | null;
    return typeof body?.error === "string" && NON_RETRYABLE_429_CODES.has(body.error);
  } catch {
    return false;
  }
}

/**
 * A `Retry-After` header as a usable number of seconds, clamped to `[0.5, maxWaitS]`, or
 * `undefined` when there is no usable value.
 *
 * `Retry-After` is vendor-controlled and may legally carry an HTTP-date rather than a
 * number of seconds, in which case parsing yields `NaN`. Left unguarded that produced a
 * `NaN` delay which compared false against every threshold and retried instantly in a busy
 * loop, and a `NaN` on the error object that silently broke a caller's own backoff.
 * Anything that is not a finite number is treated as absent.
 */
function clampRetryAfter(
  raw: string | null,
  maxWaitS: number,
): number | undefined {
  if (!raw) return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.min(Math.max(0.5, parsed), maxWaitS);
}

/** Same clamp, resolved to `defaultS` when the header gives us nothing to go on. */
function retryAfterSeconds(
  raw: string | null,
  defaultS: number,
  maxWaitS: number,
): number {
  return clampRetryAfter(raw, maxWaitS) ?? defaultS;
}

/**
 * The response body as an object, or `undefined` when it is not JSON or not a JSON object
 * (an HTML error page from a proxy, an empty body). Consumes the body.
 */
async function readErrorBody(response: Response): Promise<ErrorBody | undefined> {
  try {
    const parsed: unknown = await response.json();
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as ErrorBody)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The errors behind a failed fetch, outermost first. Undici puts the real reason in `cause`
 * (sometimes two levels down), and a connection refused on every address arrives as an
 * AggregateError whose first member names it.
 */
function causeChain(error: unknown): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = error;
  while (current !== undefined && current !== null && chain.length < 8 && !chain.includes(current)) {
    chain.push(current);
    const next = (current as { cause?: unknown }).cause;
    if (next !== undefined && next !== null) {
      current = next;
      continue;
    }
    const members = (current as { errors?: unknown }).errors;
    current = Array.isArray(members) && members.length > 0 ? members[0] : undefined;
  }
  return chain;
}

/**
 * Whether an error thrown while sending a request or reading its body means no usable response
 * arrived: a timeout, or a network failure (`fetch` rejects those with a TypeError, and undici
 * and node-fetch attach a cause or a system code). A SyntaxError from a body that is not JSON,
 * or a TypeError with neither, such as an invalid header value, is not one, and retrying it
 * cannot help.
 */
function isNetworkFailure(error: unknown, timedOut: boolean): boolean {
  if (timedOut) return true;
  if (!(error instanceof Error) || error instanceof SyntaxError) return false;
  if (error.name === "AbortError") return true;
  // Undici and node-fetch name every network failure with a string code somewhere down the
  // chain (ENOTFOUND, ECONNREFUSED, UND_ERR_SOCKET, ...).
  if (causeChain(error).some((link) => typeof (link as { code?: unknown }).code === "string" &&
    (link as { code: string }).code !== "")) {
    return true;
  }
  // A cause with no code is fetch refusing to send the request at all ("bad port",
  // "unknown scheme"): a configuration mistake that retrying cannot fix.
  const cause = (error as { cause?: unknown }).cause;
  if (cause !== undefined && cause !== null) return false;
  // Browsers reject a network failure with a bare TypeError and no cause.
  return error instanceof TypeError && /fetch|network|load failed|terminated/i.test(error.message);
}

function isLookupFailure(code?: string): boolean {
  return code === "ENOTFOUND" || code?.startsWith("EAI_") === true;
}

const TIMEOUT_CODES = new Set([
  "ETIMEDOUT",
  "ERR_SOCKET_CONNECTION_TIMEOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);
const TLS_CODE = /^(ERR_SSL_|ERR_TLS_|CERT_|UNABLE_TO_|SELF_SIGNED_|DEPTH_ZERO_|HOSTNAME_MISMATCH)/;

/**
 * Keep system error codes on NetworkError, including EAI_AGAIN after retries.
 * Fetch's own codes (UND_ERR_*) stay in the message and in `cause`.
 */
function networkCode(raw: string | undefined, reason: string): string {
  if (/^Proxy response \(\d+\)/.test(reason)) return "proxy_error";
  if (raw === undefined) return "network_error";
  if (TIMEOUT_CODES.has(raw)) return "timeout";
  if (TLS_CODE.test(raw)) return "ssl_error";
  // System error names (ENOTFOUND, ECONNREFUSED); Node's own ERR_* codes are not among them.
  if (/^E(?!RR_)[A-Z0-9_]+$/.test(raw)) return raw;
  return "network_error";
}

/** The deepest reason and code behind a network failure, for the error's message and `code`. */
function describeNetworkFailure(error: unknown): { reason: string; code: string } {
  const chain = causeChain(error);
  let reason = "";
  let code: string | undefined;
  // The outermost error is fetch's own "fetch failed"; what went wrong is further down.
  for (const link of chain.length > 1 ? chain.slice(1) : chain) {
    const { message, code: linkCode } = link as { message?: unknown; code?: unknown };
    if (typeof message === "string" && message.trim() !== "") reason = message.trim();
    if (typeof linkCode === "string" && linkCode !== "") code = linkCode;
  }
  if (reason === "") {
    const top = chain[0] as { message?: unknown } | undefined;
    reason = typeof top?.message === "string" && top.message !== "" ? top.message : String(error);
  }
  return { reason, code: networkCode(code, reason) };
}

/**
 * A pointer for the most common corporate-network failure: `HTTPS_PROXY` is set, but Node's
 * built-in fetch does not read it. Empty when it does not apply.
 */
function proxyHint(usingGlobalFetch: boolean): string {
  if (!usingGlobalFetch) return "";
  try {
    if (typeof process === "undefined" || !process.env || !process.versions?.node) return "";
    const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
    if (!proxy || process.env.NODE_USE_ENV_PROXY === "1") return "";
    return (
      " HTTPS_PROXY is set, but Node's built-in fetch ignores it unless NODE_USE_ENV_PROXY=1;" +
      " or pass a proxy-aware fetch in the `fetch` option."
    );
  } catch {
    return "";
  }
}

/** Exponential backoff with jitter, for server errors and network failures. */
function backoffMs(attempt: number): number {
  return Math.min(BASE_DELAY_MS * Math.pow(2, attempt), MAX_DELAY_MS) + Math.random() * 1000;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** @internal HTTP interface exposed to resource classes. */
export interface APIClient {
  get<T = unknown>(path: string, params?: object): Promise<T>;
  post<T = unknown>(path: string, body: unknown, extraHeaders?: Record<string, string>): Promise<T>;
}

const MISSING_KEY_MESSAGE =
  "No API key provided. Pass apiKey to new SentiSense() or set the SENTISENSE_API_KEY " +
  "environment variable. Get a free key at https://app.sentisense.ai/get-api-key";

const MISSING_KEY_HINT =
  "(No API key was sent. Set the SENTISENSE_API_KEY environment variable or pass apiKey; " +
  "get a free key at https://app.sentisense.ai/get-api-key)";

/**
 * An explicit non-empty key wins. `null` means "send no key" and skips the environment.
 * Otherwise fall back to SENTISENSE_API_KEY where a process environment exists; browser and
 * edge runtimes without `process` simply get no key.
 */
function resolveApiKey(explicit: string | null | undefined): string | undefined {
  if (explicit === null) return undefined;
  if (explicit) return explicit;
  try {
    if (typeof process !== "undefined" && process.env) {
      const fromEnv = process.env.SENTISENSE_API_KEY?.trim();
      if (fromEnv) return fromEnv;
    }
  } catch {
    // Some sandboxed runtimes throw on env access; treat as no key.
  }
  return undefined;
}

/** What {@link SentiSense.health} found: whether the API answered and took the key. */
export interface HealthStatus {
  /** The API answered and accepted the key. */
  ok: boolean;
  /**
   * An HTTP response arrived, whatever its status. `false` means the request never got one:
   * see `error` for the reason (DNS, refused connection, proxy, TLS or timeout).
   */
  reachable: boolean;
  /**
   * `true` when the API accepted the key, `false` when it refused it (401 or 403), and `null`
   * when the response says nothing about the key: no response, a 429, or a server error.
   */
  keyValid: boolean | null;
  /** The HTTP status of the response, or `null` when none arrived. */
  status: number | null;
  /** Milliseconds from sending the request to the response or the failure. */
  latencyMs: number;
  /**
   * The error the same request would have thrown from any other method, such as a
   * `NetworkError` or an `AuthenticationError`; `null` when `ok`.
   */
  error: SentiSenseError | null;
}

interface RequestOptions {
  params?: object;
  body?: unknown;
  extraHeaders?: Record<string, string>;
  /** Overrides the client's `maxRetries` for this request. */
  maxRetries?: number;
  /** Called with the status of every response that arrives. */
  onStatus?: (status: number) => void;
}

export class SentiSense implements APIClient {
  private baseUrl: string;
  private apiKey: string | undefined;
  private timeout: number;
  private maxRetries: number;
  private userAgent: string;
  private customFetch: FetchFunction | undefined;

  readonly stocks: Stocks;
  readonly documents: Documents;
  readonly etfs: Etfs;
  readonly institutional: Institutional;
  readonly insider: Insider;
  readonly politicians: Politicians;
  readonly insights: Insights;
  readonly analyst: Analyst;
  readonly entityMetrics: EntityMetrics;
  readonly newsSignals: NewsSignals;
  readonly marketMood: MarketMoodResource;
  readonly marketSummary: MarketSummaryResource;
  readonly pulse: Pulse;
  /** The ontology: entity detail, popular entities and search. */
  readonly ontology: Ontology;
  readonly indexes: Indexes;
  readonly trackers: Trackers;
  readonly calendar: Calendar;
  readonly earnings: Earnings;
  readonly screener: Screener;
  readonly options: Options;

  constructor(options: SentiSenseOptions = {}) {
    this.apiKey = resolveApiKey(options.apiKey);
    if (this.apiKey === undefined && options.apiKey !== null) {
      // Fail here, where the fix is obvious, rather than on the first call. `null` still
      // builds a client that sends no key, for callers who mean it.
      throw new AuthenticationError(MISSING_KEY_MESSAGE);
    }
    this.customFetch = options.fetch;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeout = options.timeout ?? DEFAULT_TIMEOUT;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    // A header value cannot carry CR/LF, so collapse them rather than letting a caller's
    // string decide where the header block ends.
    const suffix = options.userAgentSuffix?.replace(/[\r\n]+/g, " ").trim();
    this.userAgent = suffix
      ? `sentisense-node/${VERSION} ${suffix}`
      : `sentisense-node/${VERSION}`;

    this.stocks = new Stocks(this);
    this.documents = new Documents(this);
    this.etfs = new Etfs(this);
    this.institutional = new Institutional(this);
    this.insider = new Insider(this);
    this.politicians = new Politicians(this);
    this.insights = new Insights(this);
    this.analyst = new Analyst(this);
    this.entityMetrics = new EntityMetrics(this);
    this.newsSignals = new NewsSignals(this);
    this.marketMood = new MarketMoodResource(this);
    this.marketSummary = new MarketSummaryResource(this);
    this.pulse = new Pulse(this);
    this.ontology = new Ontology(this);
    this.indexes = new Indexes(this);
    this.trackers = new Trackers(this);
    this.calendar = new Calendar(this);
    this.earnings = new Earnings(this);
    this.screener = new Screener(this);
    this.options = new Options(this);
  }

  /**
   * Removed in 1.0.0: use `client.ontology`.
   * @deprecated
   */
  get kb(): never {
    throw removedError("client.kb", "Use client.ontology.");
  }

  /**
   * Check that the API answers and accepts this client's key, without throwing.
   *
   * Sends one request, with no retries, to `GET /api/v1`, the API's key check, using this
   * client's key, base URL, `fetch` and timeout, and reports what happened:
   *
   * ```ts
   * const status = await client.health();
   * if (!status.ok) console.error(status.error?.message);
   * ```
   *
   * The call does not count toward the monthly allowance; the per-minute limit still applies.
   */
  async health(): Promise<HealthStatus> {
    const started = Date.now();
    let status: number | null = null;
    try {
      await this.request("GET", "/api/v1", {
        maxRetries: 0,
        onStatus: (code) => {
          status = code;
        },
      });
      return { ok: true, reachable: true, keyValid: true, status, latencyMs: Date.now() - started, error: null };
    } catch (error) {
      const latencyMs = Date.now() - started;
      const failure =
        error instanceof SentiSenseError
          ? error
          : new SentiSenseError(error instanceof Error ? error.message : String(error));
      return {
        ok: false,
        reachable: status !== null,
        // With no key sent (apiKey: null) a 401 says nothing about a key.
        keyValid: failure instanceof AuthenticationError && status !== null && this.apiKey ? false : null,
        status,
        latencyMs,
        error: failure,
      };
    }
  }

  /** @internal */
  async get<T = unknown>(path: string, params?: object): Promise<T> {
    return this.request<T>("GET", path, { params });
  }

  /** @internal */
  async post<T = unknown>(path: string, body: unknown, extraHeaders?: Record<string, string>): Promise<T> {
    return this.request<T>("POST", path, { body, extraHeaders });
  }

  private async request<T>(method: "GET" | "POST", path: string, options: RequestOptions): Promise<T> {
    const url = this.buildUrl(path, options.params);
    // Caller headers first, so they can never replace the key, content type or User-Agent below.
    const headers: Record<string, string> = {
      ...options.extraHeaders,
      "Accept": "application/json",
    };
    if (method === "POST") {
      headers["Content-Type"] = "application/json";
    }

    if (this.apiKey) {
      headers["X-SentiSense-API-Key"] = this.apiKey;
    }

    // User-Agent is only set in Node.js (browsers disallow it)
    if (typeof process !== "undefined" && process.versions?.node) {
      headers["User-Agent"] = this.userAgent;
    }

    const body = method === "POST" ? JSON.stringify(options.body) : undefined;
    const maxRetries = options.maxRetries ?? this.maxRetries;
    // Looked up per request, not at construction, so a fetch installed later is used.
    const fetchImpl: FetchFunction = this.customFetch ?? ((input, init) => fetch(input, init));
    let delayMs = 0;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (delayMs > 0) {
        await sleep(delayMs);
        delayMs = 0;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeout);

      try {
        // The option is typed loosely so other fetch implementations fit; what comes back is
        // read as a standard Response.
        const response = (await fetchImpl(url, {
          method,
          headers,
          body,
          signal: controller.signal,
        })) as unknown as Response;
        options.onStatus?.(response.status);

        // 202 means a deep chart range is still being built server-side. It is a 2xx, so
        // without this it would fall through and return an empty array: the caller would
        // see "no data" rather than "not ready yet", which is the exact confusion the
        // status code exists to prevent. Retry honouring Retry-After, then surface it.
        if (method === "GET" && response.status === 202) {
          const waitSeconds = retryAfterSeconds(
            response.headers.get("Retry-After"),
            DEEP_HISTORY_FALLBACK_WAIT_S,
            MAX_DEEP_HISTORY_WAIT_S,
          );
          try { await response.body?.cancel(); } catch { /* ignore */ }
          if (attempt < maxRetries) {
            delayMs = waitSeconds * 1000;
            continue;
          }
          throw new DeepHistoryUnavailableError(
            "Deep history is still being assembled. Retry in a few seconds.",
            waitSeconds,
          );
        }

        if (!response.ok) {
          // The monthly allowance is spent: no wait inside this process will clear it.
          // Surface it at once with the server's message, which says when it resets.
          if (response.status === 429 && (await isAllowanceExhausted(response))) {
            await this.handleErrorResponse(response);
          }
          const isRetryable = response.status === 429 || response.status >= 500;
          if (isRetryable && attempt < maxRetries) {
            if (response.status === 429 || response.status === 503) {
              // 503 carries Retry-After for the same reason 429 does: the server knows when
              // it will have capacity and we do not. Backing off on our own guess would
              // retry into a server that is still saturated.
              const requestedS = retryAfterSeconds(
                response.headers.get("Retry-After"),
                RATE_LIMIT_FALLBACK_WAIT_S,
                Number.POSITIVE_INFINITY,
              );
              if (requestedS > MAX_RATE_LIMIT_WAIT_S) {
                // Retrying early would spend another request against a server that just told
                // us it is not ready. Hand the caller the figure so it can resume later.
                const errorBody = await readErrorBody(response);
                throw new TemporarilyUnavailableError(
                  `Server asked for a ${Math.round(requestedS)}s wait, longer than this ` +
                    `client's ${MAX_RATE_LIMIT_WAIT_S}s budget`,
                  requestedS,
                  undefined,
                  errorBody,
                );
              }
              delayMs = requestedS * 1000;
            } else {
              delayMs = backoffMs(attempt);
            }
            try { await response.body?.cancel(); } catch { /* ignore */ }
            continue;
          }
          await this.handleErrorResponse(response);
        }

        return withPublicIds((await response.json()) as T);
      } catch (error) {
        if (error instanceof SentiSenseError) throw error;
        if (!isNetworkFailure(error, controller.signal.aborted)) {
          // A body that is not JSON, or a request fetch refused to build: retrying cannot help.
          throw this.requestError(error);
        }
        const failure = this.networkError(error, url, controller.signal.aborted, attempt + 1);
        const permanentLookupFailure = isLookupFailure(failure.code) && failure.code !== "EAI_AGAIN";
        // A proxy that answered 403 or 407 will answer it again; one that answered 5xx may recover.
        const proxyRefusal = failure.code === "proxy_error" && /Proxy response \(4\d\d\)/.test(failure.message);
        if (failure.code === "ECONNREFUSED" || permanentLookupFailure || proxyRefusal || attempt >= maxRetries) {
          throw failure;
        }
        delayMs = backoffMs(attempt);
      } finally {
        clearTimeout(timer);
      }
    }

    throw new SentiSenseError("All retries exhausted");
  }

  /** A failure that is not a network one, with the reason fetch put in its cause, if any. */
  private requestError(error: unknown): SentiSenseError {
    const message = error instanceof Error ? error.message : "Unknown error";
    const chain = causeChain(error);
    const deepest = chain.length > 1 ? (chain[chain.length - 1] as { message?: unknown }).message : undefined;
    const failure = new SentiSenseError(
      typeof deepest === "string" && deepest !== "" && deepest !== message ? `${message}: ${deepest}` : message,
    );
    if (chain.length > 1) failure.cause = error;
    return failure;
  }

  private networkError(error: unknown, url: string, timedOut: boolean, attempts: number): NetworkError {
    const host = new URL(url).host;
    const tries = attempts > 1 ? ` (gave up after ${attempts} attempts)` : "";
    const isTimeout = timedOut || (error instanceof Error && error.name === "AbortError");
    if (isTimeout) {
      return new NetworkError(
        `Request to ${host} timed out after ${this.timeout}ms${tries}`,
        "timeout",
        error,
      );
    }
    const { reason, code } = describeNetworkFailure(error);
    const hint = proxyHint(this.customFetch === undefined);
    const detail = code === "ECONNREFUSED" ? "Connection refused. " : isLookupFailure(code) ? "DNS lookup failed. " : "";
    const message = `Could not reach ${host}: ${detail}${reason}${tries}`;
    return new NetworkError(
      hint ? `${message}${/[.!?]$/.test(message) ? "" : "."}${hint}` : message,
      code,
      error,
    );
  }

  private buildUrl(path: string, params?: object): string {
    // Every endpoint lives under /api/. Anything else (a page path, another host, a value that
    // is not a string, or `..` segments that resolve out of /api/) is refused here, before a
    // request or the API key leaves the process.
    const refuse = () =>
      new SentiSenseError(
        `Refusing to request ${JSON.stringify(String(path)).slice(0, 80)}: API paths start with /api/`,
      );
    if (typeof path !== "string" || !path.startsWith("/api/")) throw refuse();
    const url = new URL(path, this.baseUrl);
    if (!url.pathname.startsWith("/api/")) throw refuse();
    if (params) {
      for (const [key, value] of Object.entries(params as Record<string, unknown>)) {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      }
    }
    return url.toString();
  }

  private async handleErrorResponse(response: Response): Promise<never> {
    // Kept whole on the error as `body`, so a 404's coverage block or a 429's upgrade block
    // stays readable. Undefined when the response was not a JSON object.
    const body = await readErrorBody(response);

    const message = (body?.message as string | undefined) ?? response.statusText ?? "API request failed";
    const code = body?.error as string | undefined;

    switch (response.status) {
      case 401:
      case 403:
        throw new AuthenticationError(
          this.apiKey ? message : `${message} ${MISSING_KEY_HINT}`,
          response.status,
          code,
          body,
        );
      case 404:
        throw new NotFoundError(message, code, body);
      case 429: {
        // Same clamp the retry loop uses, so a caller running its own backoff off
        // `error.retryAfter` gets a number it can pass to setTimeout, or nothing at all.
        const retryAfter = clampRetryAfter(
          response.headers.get("Retry-After"),
          MAX_RATE_LIMIT_WAIT_S,
        );
        throw new RateLimitError(message, code, retryAfter, body);
      }
      default:
        throw new APIError(message, response.status, code, body);
    }
  }
}
