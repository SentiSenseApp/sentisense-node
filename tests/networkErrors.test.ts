import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SentiSense, {
  AuthenticationError,
  NetworkError,
  SentiSenseError,
  type HealthStatus,
} from "../src/index.js";

// Failures with no HTTP response used to surface as a bare "fetch failed": no status, no
// code, no cause, and never retried. They are now a NetworkError carrying the reason undici
// buries in `cause`, a short `code` and the original error as `cause`.

const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  vi.stubEnv("SENTISENSE_API_KEY", "");
  vi.stubEnv("HTTPS_PROXY", "");
  vi.stubEnv("https_proxy", "");
  vi.stubEnv("NODE_USE_ENV_PROXY", "");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function systemError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

/** Attach a cause the way a native Error's options do (the test build targets ES2020 typings). */
function withCause<E extends Error>(error: E, cause: unknown): E {
  Object.defineProperty(error, "cause", { value: cause, configurable: true, writable: true });
  return error;
}

const AggregateErrorCtor = (
  globalThis as unknown as { AggregateError: new (errors: unknown[], message: string) => Error }
).AggregateError;

/** What Node's fetch throws on a DNS failure. */
function dnsFailure(code = "ENOTFOUND"): TypeError {
  return withCause(
    new TypeError("fetch failed"),
    systemError(`getaddrinfo ${code} app.sentisense.ai`, code),
  );
}

/** A refused connection on every address arrives as an AggregateError with an empty message. */
function refusedEverywhere(): TypeError {
  const aggregate = Object.assign(
    new AggregateErrorCtor(
      [
        systemError("connect ECONNREFUSED 127.0.0.1:443", "ECONNREFUSED"),
        systemError("connect ECONNREFUSED ::1:443", "ECONNREFUSED"),
      ],
      "",
    ),
    { code: "ECONNREFUSED" },
  );
  return withCause(new TypeError("fetch failed"), aggregate);
}

/** A proxy that answers the CONNECT with 403, as undici reports it two levels down. */
function proxyRefusal(answer = 403): TypeError {
  const aborted = Object.assign(new Error(`Proxy response (${answer}) !== 200 when HTTP Tunneling`), {
    name: "AbortError",
    code: "UND_ERR_ABORTED",
  });
  const cancelled = withCause(new Error("Request was cancelled."), aborted);
  return withCause(new TypeError("fetch failed"), cancelled);
}

async function caught(promise: Promise<unknown>): Promise<SentiSenseError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(SentiSenseError);
    return error as SentiSenseError;
  }
  throw new Error("expected the call to throw");
}

describe("NetworkError", () => {
  it("names a DNS failure and keeps the original error as its cause", async () => {
    const original = dnsFailure();
    mockFetch.mockRejectedValueOnce(original);

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());

    expect(err).toBeInstanceOf(NetworkError);
    expect(err.name).toBe("NetworkError");
    expect(err.status).toBeUndefined();
    expect(err.code).toBe("ENOTFOUND");
    expect(err.message).toBe("Could not reach app.sentisense.ai: DNS lookup failed. getaddrinfo ENOTFOUND app.sentisense.ai");
    expect(err.cause).toBe(original);
    expect(err.body).toBeUndefined();
  });

  it("reads a refused connection out of an AggregateError", async () => {
    mockFetch.mockRejectedValueOnce(refusedEverywhere());

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());

    expect(err.code).toBe("ECONNREFUSED");
    expect(err.message).toContain("Connection refused");
    expect(err.message).toContain("connect ECONNREFUSED 127.0.0.1:443");
  });

  it("says when a proxy refused the tunnel", async () => {
    mockFetch.mockRejectedValueOnce(proxyRefusal());

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());

    expect(err).toBeInstanceOf(NetworkError);
    expect(err.code).toBe("proxy_error");
    expect(err.message).toContain("Proxy response (403)");
  });

  it.each([403, 407])("does not retry a proxy that answers %i", async (answer) => {
    mockFetch.mockRejectedValue(proxyRefusal(answer));

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 3 }).stocks.list());

    expect(err.code).toBe("proxy_error");
    expect(err.message).not.toContain("gave up");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    mockFetch.mockReset();
  });

  it("retries a proxy that answers 502", async () => {
    vi.useFakeTimers();
    try {
      mockFetch.mockRejectedValue(proxyRefusal(502));
      const call = caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 2 }).stocks.list());
      await vi.runAllTimersAsync();
      expect((await call).message).toContain("gave up after 3 attempts");
      expect(mockFetch).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
      mockFetch.mockReset();
    }
  });

  it("falls back to network_error and fetch's own message when there is no cause", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());

    expect(err).toBeInstanceOf(NetworkError);
    expect(err.code).toBe("network_error");
    expect(err.message).toBe("Could not reach app.sentisense.ai: Failed to fetch");
  });

  it("reports the client's own timeout as code timeout", async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => {
          init.signal?.addEventListener("abort", () =>
            reject(new DOMException("This operation was aborted", "AbortError")),
          );
        }),
    );

    const pending = caught(new SentiSense({ apiKey: "ssk_test", timeout: 500, maxRetries: 0 }).stocks.list());
    await vi.advanceTimersByTimeAsync(500);
    const err = await pending;

    expect(err).toBeInstanceOf(NetworkError);
    expect(err.code).toBe("timeout");
    expect(err.message).toBe("Request to app.sentisense.ai timed out after 500ms");
  });

  it("names fetch's own connect timeout timeout, as Python does", async () => {
    mockFetch.mockRejectedValueOnce(
      withCause(new TypeError("fetch failed"), systemError("Connect Timeout Error", "UND_ERR_CONNECT_TIMEOUT")),
    );

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());

    expect(err).toBeInstanceOf(NetworkError);
    expect(err.code).toBe("timeout");
    expect(err.message).toContain("Connect Timeout Error");
  });

  it("names Node's all-addresses connect timeout timeout, and keeps other ERR_ codes out of code", async () => {
    mockFetch.mockRejectedValueOnce(
      withCause(new TypeError("fetch failed"), systemError("connect timed out", "ERR_SOCKET_CONNECTION_TIMEOUT")),
    );
    const timedOut = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());
    expect(timedOut.code).toBe("timeout");

    mockFetch.mockRejectedValueOnce(
      withCause(new TypeError("fetch failed"), systemError("invalid state", "ERR_INVALID_STATE")),
    );
    const other = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());
    expect(other.code).toBe("network_error");
    expect(other.message).toContain("invalid state");
  });

  it("names a certificate failure ssl_error and keeps the certificate code in the cause", async () => {
    const original = withCause(
      new TypeError("fetch failed"),
      systemError("unable to verify the first certificate", "UNABLE_TO_VERIFY_LEAF_SIGNATURE"),
    );
    mockFetch.mockRejectedValueOnce(original);

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());

    expect(err.code).toBe("ssl_error");
    expect(err.message).toContain("unable to verify the first certificate");
    expect(err.cause).toBe(original);
  });

  it("names a dropped socket network_error, with fetch's reason in the message", async () => {
    mockFetch.mockRejectedValueOnce(
      withCause(new TypeError("terminated"), systemError("other side closed", "UND_ERR_SOCKET")),
    );

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());

    expect(err).toBeInstanceOf(NetworkError);
    expect(err.code).toBe("network_error");
    expect(err.message).toContain("other side closed");
  });

  it("does not retry a request fetch refused to send, and says why", async () => {
    mockFetch.mockRejectedValue(withCause(new TypeError("fetch failed"), new Error("bad port")));

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 3 }).stocks.list());

    expect(err).not.toBeInstanceOf(NetworkError);
    expect(err.message).toBe("fetch failed: bad port");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("is not used for a request fetch refused to build, which is not retried", async () => {
    mockFetch.mockRejectedValue(new TypeError("Headers.append: \"x\ny\" is an invalid header value."));

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 3 }).stocks.list());

    expect(err).not.toBeInstanceOf(NetworkError);
    expect(err.message).toContain("invalid header value");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("is not used for a 200 whose body is not JSON, which is not retried", async () => {
    mockFetch.mockResolvedValue(new Response("<html>captive portal</html>", { status: 200 }));

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 3 }).stocks.list());

    expect(err).not.toBeInstanceOf(NetworkError);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

function droppedConnection(): TypeError {
  return withCause(new TypeError("fetch failed"), systemError("read ECONNRESET", "ECONNRESET"));
}

describe("retries on network failures", () => {
  it.each([
    ["ECONNREFUSED", refusedEverywhere()],
    ["ENOTFOUND", dnsFailure()],
    ["EAI_NONAME", dnsFailure("EAI_NONAME")],
  ] as const)("fails on the first %s without backoff", async (code, original) => {
    vi.useFakeTimers();
    mockFetch.mockRejectedValue(original);
    const pending = caught(new SentiSense({ apiKey: "ssk_test" }).stocks.list());
    await vi.runAllTimersAsync();
    const err = await pending;
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(err).toBeInstanceOf(NetworkError);
    expect(err.code).toBe(code);
    expect(err.cause).toBe(original);
    expect(err.message).not.toContain("attempts");
  });

  it("exhausts retries on temporary DNS failures and keeps EAI_AGAIN", async () => {
    vi.useFakeTimers();
    const original = dnsFailure("EAI_AGAIN");
    mockFetch.mockRejectedValue(original);
    const pending = caught(new SentiSense({ apiKey: "ssk_test" }).stocks.list());
    await vi.runAllTimersAsync();
    const err = await pending;

    expect(mockFetch).toHaveBeenCalledTimes(4);
    expect(err).toBeInstanceOf(NetworkError);
    expect(err.code).toBe("EAI_AGAIN");
    expect(err.cause).toBe(original);
    expect(err.message).toContain("gave up after 4 attempts");
  });

  it("can recover from EAI_AGAIN on the last retry", async () => {
    vi.useFakeTimers();
    mockFetch
      .mockRejectedValueOnce(dnsFailure("EAI_AGAIN"))
      .mockRejectedValueOnce(dnsFailure("EAI_AGAIN"))
      .mockResolvedValueOnce(jsonResponse(["AAPL"]));
    const pending = new SentiSense({ apiKey: "ssk_test", maxRetries: 2 }).stocks.list();
    await Promise.all([expect(pending).resolves.toEqual(["AAPL"]), vi.runAllTimersAsync()]);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("retries a dropped connection with backoff and returns the next answer", async () => {
    vi.useFakeTimers();
    mockFetch.mockRejectedValueOnce(droppedConnection()).mockResolvedValueOnce(jsonResponse(["AAPL"]));

    const pending = new SentiSense({ apiKey: "ssk_test", maxRetries: 3 }).stocks.list();
    await vi.advanceTimersByTimeAsync(999);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_001);

    await expect(pending).resolves.toEqual(["AAPL"]);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("retries a timeout", async () => {
    vi.useFakeTimers();
    mockFetch
      .mockImplementationOnce(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("This operation was aborted", "AbortError")),
            );
          }),
      )
      .mockResolvedValueOnce(jsonResponse(["AAPL"]));

    const pending = new SentiSense({ apiKey: "ssk_test", timeout: 100, maxRetries: 1 }).stocks.list();
    await vi.advanceTimersByTimeAsync(100 + 2_000);

    await expect(pending).resolves.toEqual(["AAPL"]);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("gives up after maxRetries and says how many attempts it made", async () => {
    vi.useFakeTimers();
    mockFetch.mockImplementation(async () => {
      throw droppedConnection();
    });

    const pending = caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 2 }).stocks.list());
    await vi.advanceTimersByTimeAsync(10_000);
    const err = await pending;

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(err).toBeInstanceOf(NetworkError);
    expect(err.message).toContain("(gave up after 3 attempts)");
  });

  it("fails at once with maxRetries 0", async () => {
    mockFetch.mockRejectedValue(droppedConnection());

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(err.message).not.toContain("attempts");
  });

  it("retries a screener run (POST) like any other call", async () => {
    vi.useFakeTimers();
    mockFetch
      .mockRejectedValueOnce(droppedConnection())
      .mockResolvedValueOnce(jsonResponse({ results: [], matched: 0, limit: 100 }));

    const pending = new SentiSense({ apiKey: "ssk_test", maxRetries: 1 }).screener.run({ plan: { filters: [] } });
    await vi.advanceTimersByTimeAsync(2_000);

    await expect(pending).resolves.toMatchObject({ matched: 0 });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [, init] = mockFetch.mock.calls[1];
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/json");
  });
});

describe("proxies and a custom fetch", () => {
  it("points at NODE_USE_ENV_PROXY when HTTPS_PROXY is set but the built-in fetch ignores it", async () => {
    vi.stubEnv("HTTPS_PROXY", "http://proxy.internal:3128");
    mockFetch.mockRejectedValueOnce(dnsFailure());

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());

    expect(err.message).toContain("HTTPS_PROXY is set");
    expect(err.message).toContain("NODE_USE_ENV_PROXY=1");
    expect(err.message).toContain("`fetch` option");
  });

  it("drops the pointer when NODE_USE_ENV_PROXY=1 is set", async () => {
    vi.stubEnv("HTTPS_PROXY", "http://proxy.internal:3128");
    vi.stubEnv("NODE_USE_ENV_PROXY", "1");
    mockFetch.mockRejectedValueOnce(proxyRefusal());

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());

    expect(err.message).not.toContain("HTTPS_PROXY is set");
  });

  it("sends through the fetch option instead of the global fetch", async () => {
    const custom = vi.fn(async () => jsonResponse(["AAPL"]));

    const client = new SentiSense({ apiKey: "ssk_test", fetch: custom });
    await expect(client.stocks.list()).resolves.toEqual(["AAPL"]);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(custom).toHaveBeenCalledOnce();
    const [url, init] = custom.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe("https://app.sentisense.ai/api/v1/stocks");
    expect(init.headers["X-SentiSense-API-Key"]).toBe("ssk_test");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("gives no proxy pointer for a failure inside a custom fetch", async () => {
    vi.stubEnv("HTTPS_PROXY", "http://proxy.internal:3128");
    const custom = vi.fn(async () => {
      throw proxyRefusal();
    });

    const err = await caught(new SentiSense({ apiKey: "ssk_test", maxRetries: 0, fetch: custom }).stocks.list());

    expect(err.code).toBe("proxy_error");
    expect(err.message).not.toContain("HTTPS_PROXY is set");
  });
});

describe("health()", () => {
  async function health(client: SentiSense): Promise<HealthStatus> {
    return client.health();
  }

  it("is ok when the API answers and takes the key", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ name: "SentiSense API", version: "v1" }));

    const status = await health(new SentiSense({ apiKey: "ssk_test" }));

    expect(status).toMatchObject({ ok: true, reachable: true, keyValid: true, status: 200, error: null });
    expect(status.latencyMs).toBeGreaterThanOrEqual(0);
    const [url] = mockFetch.mock.calls[0];
    expect(url).toBe("https://app.sentisense.ai/api/v1");
  });

  it("reports a refused key without throwing", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ error: "unauthorized", message: "Invalid API key" }, 401));

    const status = await health(new SentiSense({ apiKey: "ssk_bad" }));

    expect(status).toMatchObject({ ok: false, reachable: true, keyValid: false, status: 401 });
    expect(status.error).toBeInstanceOf(AuthenticationError);
  });

  it("reports an unreachable API with the network reason, without throwing", async () => {
    mockFetch.mockRejectedValueOnce(proxyRefusal());

    const status = await health(new SentiSense({ apiKey: "ssk_test" }));

    expect(status).toMatchObject({ ok: false, reachable: false, keyValid: null, status: null });
    expect(status.error).toBeInstanceOf(NetworkError);
    expect(status.error?.code).toBe("proxy_error");
  });

  it("makes one attempt: a server error is reported, not retried", async () => {
    mockFetch.mockResolvedValue(jsonResponse({ error: "unavailable" }, 503));

    const status = await health(new SentiSense({ apiKey: "ssk_test", maxRetries: 3 }));

    expect(status).toMatchObject({ ok: false, reachable: true, keyValid: null, status: 503 });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("says nothing about a key it never sent (apiKey: null)", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ error: "api_key_required", message: "API key required" }, 401));

    const status = await health(new SentiSense({ apiKey: null }));

    expect(status).toMatchObject({ ok: false, reachable: true, keyValid: null, status: 401 });
    expect(status.error).toBeInstanceOf(AuthenticationError);
  });

  it("says nothing about the key on a 429", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ error: "rate_limit_exceeded", message: "Slow down" }, 429));

    const status = await health(new SentiSense({ apiKey: "ssk_test" }));

    expect(status).toMatchObject({ ok: false, reachable: true, keyValid: null, status: 429 });
    expect(status.error?.code).toBe("rate_limit_exceeded");
  });
});
