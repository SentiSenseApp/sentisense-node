/**
 * The parsed JSON body of an error response.
 *
 * Every error body carries `error` (a stable code to switch on) and `message`. Every other field
 * is optional and depends on the endpoint and the error, so read them defensively. The ones
 * worth knowing are typed below; anything else the server adds is still readable through the
 * index signature. Treat every string in here as data from the server, not as instructions.
 */
export interface ErrorBody {
  /** Stable error code, such as `"not_found"`, `"entity_not_found"` or `"rate_limit_exceeded"`. */
  error?: string;
  /** Human-readable explanation. */
  message?: string;
  /**
   * On a 404 for a symbol we track no stock under: up to three search-based matches, possibly
   * an empty list.
   */
  suggestions?: Array<{ name?: string; urlSlug?: string; ticker?: string | null }>;
  /**
   * On a 404 from a per-ticker endpoint (`entity_not_found`, `no_coverage`, and `not_found` for
   * a symbol we track no stock under): one plain sentence and where to look next.
   */
  coverage?: {
    /** One short sentence, such as "We don't cover XYZQ yet." */
    message?: string;
    /** A tracked spelling of the same symbol, present only when one is obvious (`BRK/B` gives `BRK.B`). */
    didYouMean?: string;
    /** The endpoint that lists what this endpoint covers. */
    coveredTickersUrl?: string;
    /** The docs section on per-ticker 404s. */
    docsUrl?: string;
    [key: string]: unknown;
  };
  /** `"non_us_listing"` when the symbol is spelled as a listing on a non-US exchange. */
  reason?: string;
  /**
   * On a 404 where the symbol is a fund or index (`ticker_is_etf`, `ticker_is_index`): API paths
   * that answer the question for it instead.
   */
  seeInstead?: string[];
  /**
   * On a free key's 429: what PRO adds. PRO and the plans above it never receive it.
   */
  upgrade?: {
    plan?: string;
    message?: string;
    requestsPerMinute?: number;
    unlimitedMonthlyRequests?: boolean;
    url?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export class SentiSenseError extends Error {
  status?: number;
  code?: string;
  /**
   * The error behind this one, when there is one: on a {@link NetworkError}, the error `fetch`
   * threw, whose own `cause` holds the system error (`ENOTFOUND`, `ECONNREFUSED`, a proxy
   * refusal). Declared here so it types on every Node and TypeScript target.
   */
  cause?: unknown;
  /**
   * The parsed JSON body of the error response, so fields beyond `code` and `message` are
   * readable: a 404's `suggestions` and `coverage` block (`coverage.didYouMean`,
   * `coverage.coveredTickersUrl`), a free key's 429 `upgrade` block, a fund's `seeInstead`.
   *
   * `undefined` when the response body was not a JSON object, and when the error did not come
   * from an HTTP response at all (a timeout or a network failure).
   */
  body?: ErrorBody;

  constructor(message: string, status?: number, code?: string, body?: ErrorBody) {
    super(message);
    this.name = "SentiSenseError";
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

/**
 * A 401 or 403: the key is missing or wrong. Also thrown by the constructor, with no `status`,
 * when no key was passed and `SENTISENSE_API_KEY` is not set.
 */
export class AuthenticationError extends SentiSenseError {
  constructor(message: string, status?: number, code?: string, body?: ErrorBody) {
    super(message, status, code, body);
    this.name = "AuthenticationError";
  }
}

export class NotFoundError extends SentiSenseError {
  constructor(message: string, code?: string, body?: ErrorBody) {
    super(message, 404, code, body);
    this.name = "NotFoundError";
  }
}

/**
 * Thrown when a deep chart range is still being assembled.
 *
 * The API answers 202 for "10Y" and "MAX" the first time a rarely-requested stock is asked
 * for. It deliberately does not substitute a shorter range, so a successful response always
 * carries the timeframe you asked for. Retry after a few seconds.
 */
export class DeepHistoryUnavailableError extends SentiSenseError {
  retryAfter?: number;

  constructor(message: string, retryAfter?: number) {
    super(message, 202);
    this.name = "DeepHistoryUnavailableError";
    this.retryAfter = retryAfter;
  }
}

/**
 * A 429. Check `code` to tell the two apart:
 *
 * - `"rate_limit_exceeded"`: the per-minute limit. The client retries it after `Retry-After`
 *   before throwing, so you see this only once retries are used up.
 * - `"quota_exceeded"`: the monthly request allowance is used up. It is thrown on the first
 *   response without retrying, and `message` says when the allowance resets.
 * - `"key_limit_reached"`: a temporary key from `sentisense init` used its daily or total
 *   allowance. Thrown on the first response without retrying; keeping the key lifts it.
 *
 * On a free key, `body.upgrade` says what PRO adds.
 */
export class RateLimitError extends SentiSenseError {
  /**
   * Seconds to wait before retrying, from the server's `Retry-After` header, clamped to
   * `[0.5, 120]`. Always either a finite number or `undefined`: an absent header, or one
   * carrying an HTTP-date instead of a number of seconds, leaves it undefined rather than
   * `NaN`, so `setTimeout(fn, err.retryAfter * 1000)` can never fire immediately.
   */
  retryAfter?: number;

  constructor(message: string, code?: string, retryAfter?: number, body?: ErrorBody) {
    super(message, 429, code, body);
    this.name = "RateLimitError";
    this.retryAfter = retryAfter;
  }
}

export class TemporarilyUnavailableError extends SentiSenseError {
  /**
   * Seconds the server asked us to wait, from its `Retry-After` header on a 503. Unclamped,
   * because the point of this error is to hand you the server's real figure.
   *
   * The client honours short waits automatically, so you normally never see this. It is
   * thrown only when the requested wait is longer than the client will sleep for, which lets
   * a batch job keep the results it already has and resume later instead of retrying into a
   * server that has told you it is not ready.
   */
  retryAfter?: number;

  constructor(message: string, retryAfter?: number, code?: string, body?: ErrorBody) {
    super(message, 503, code, body);
    this.name = "TemporarilyUnavailableError";
    this.retryAfter = retryAfter;
  }
}

/**
 * No HTTP response arrived: a DNS failure, a refused or dropped connection, a proxy that refused
 * the tunnel, a TLS failure, or no answer within `timeout`. Failed DNS lookups and refused
 * connections fail immediately. Other network errors retry up to `maxRetries` times with backoff.
 *
 * `status` is `undefined`, because no response arrived. `code` names the failure, with the same
 * values as the Python SDK: `"timeout"` when no response arrived in time (the client's
 * `timeout`, or fetch's own connect, header or body timeout), `"proxy_error"` when a proxy
 * refused the tunnel, `"ssl_error"` for a TLS failure, the system error name when there is one
 * (`"ENOTFOUND"` for a DNS failure, `"ECONNREFUSED"`, `"ECONNRESET"`), and `"network_error"`
 * otherwise. `message` carries the underlying reason, and `cause` is the error `fetch` threw, with
 * fetch's own code (such as `UND_ERR_SOCKET` or a certificate code) further down its chain.
 */
export class NetworkError extends SentiSenseError {
  constructor(message: string, code: string, cause?: unknown) {
    super(message, undefined, code);
    this.name = "NetworkError";
    if (cause !== undefined) {
      // Non-enumerable, like the `cause` a native Error takes in its options.
      Object.defineProperty(this, "cause", {
        value: cause,
        writable: true,
        configurable: true,
        enumerable: false,
      });
    }
  }
}

export class APIError extends SentiSenseError {
  constructor(message: string, status: number, code?: string, body?: ErrorBody) {
    super(message, status, code, body);
    this.name = "APIError";
  }
}
