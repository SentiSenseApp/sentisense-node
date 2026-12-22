import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SentiSense, {
  AuthenticationError,
  NotFoundError,
  RateLimitError,
  APIError,
  SentiSenseError,
} from "../src/index.js";

const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  vi.stubEnv("SENTISENSE_API_KEY", "");
});

afterEach(() => {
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

function errorResponse(
  status: number,
  body: { error?: string; message?: string } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("SentiSense client", () => {
  it("constructs with defaults", () => {
    const client = new SentiSense({ apiKey: "ssk_test" });
    expect(client).toBeDefined();
    expect(client.stocks).toBeDefined();
    expect(client.documents).toBeDefined();
    expect(client.institutional).toBeDefined();
    expect(client.entityMetrics).toBeDefined();
    expect(client.newsSignals).toBeDefined();
    expect(client.marketMood).toBeDefined();
    expect(client.ontology).toBeDefined();
  });

  it("sets API key header", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(["AAPL"]));

    const client = new SentiSense({ apiKey: "ssk_test_123" });
    await client.stocks.list();

    expect(mockFetch).toHaveBeenCalledOnce();
    const [, init] = mockFetch.mock.calls[0];
    expect(init.headers["X-SentiSense-API-Key"]).toBe("ssk_test_123");
  });

  it("omits API key header for apiKey: null", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(["AAPL"]));

    const client = new SentiSense({ apiKey: null });
    await client.stocks.list();

    const [, init] = mockFetch.mock.calls[0];
    expect(init.headers["X-SentiSense-API-Key"]).toBeUndefined();
  });

  it("uses custom base URL", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(["AAPL"]));

    const client = new SentiSense({ apiKey: "ssk_test", baseUrl: "https://custom.example.com/" });
    await client.stocks.list();

    const [url] = mockFetch.mock.calls[0];
    expect(url).toContain("https://custom.example.com/api/v1/stocks");
  });

  it("sets User-Agent header in Node.js", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(["AAPL"]));

    const client = new SentiSense({ apiKey: "ssk_test" });
    await client.stocks.list();

    const [, init] = mockFetch.mock.calls[0];
    expect(init.headers["User-Agent"]).toMatch(/^sentisense-node\//);
  });

  it("appends userAgentSuffix to the User-Agent", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(["AAPL"]));

    const client = new SentiSense({ apiKey: "ssk_test", userAgentSuffix: "my-bot/1.4 agent/research-desk" });
    await client.stocks.list();

    const [, init] = mockFetch.mock.calls[0];
    expect(init.headers["User-Agent"]).toMatch(
      /^sentisense-node\/\d+\.\d+\.\d+ my-bot\/1\.4 agent\/research-desk$/,
    );
  });

  it("appends userAgentSuffix on POST requests too", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ results: [], matched: 0, limit: 100 }));

    const client = new SentiSense({ apiKey: "ssk_test", userAgentSuffix: "my-bot/1.4" });
    await client.screener.run({ plan: { filters: [] } });

    const [, init] = mockFetch.mock.calls[0];
    expect(init.headers["User-Agent"]).toContain(" my-bot/1.4");
  });

  it("ignores an empty userAgentSuffix", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(["AAPL"]));

    const client = new SentiSense({ apiKey: "ssk_test", userAgentSuffix: "   " });
    await client.stocks.list();

    const [, init] = mockFetch.mock.calls[0];
    expect(init.headers["User-Agent"]).toMatch(/^sentisense-node\/\d+\.\d+\.\d+$/);
  });

  it("collapses newlines in userAgentSuffix so it cannot end the header block", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(["AAPL"]));

    const client = new SentiSense({ apiKey: "ssk_test", userAgentSuffix: "my-bot/1.4\r\nX-Injected: yes" });
    await client.stocks.list();

    const [, init] = mockFetch.mock.calls[0];
    expect(init.headers["User-Agent"]).toBe(
      init.headers["User-Agent"].replace(/[\r\n]/g, ""),
    );
    expect(init.headers["User-Agent"]).toContain("my-bot/1.4 X-Injected: yes");
  });
});

describe("error handling", () => {
  it("throws AuthenticationError on 401", async () => {
    mockFetch.mockResolvedValueOnce(
      errorResponse(401, { error: "invalid_api_key", message: "Invalid API key" }),
    );

    const client = new SentiSense({ apiKey: "bad_key" });
    await expect(client.stocks.list()).rejects.toThrow(AuthenticationError);
  });

  it("throws AuthenticationError on 403", async () => {
    mockFetch.mockResolvedValueOnce(
      errorResponse(403, { error: "api_access_disabled", message: "PRO required" }),
    );

    const client = new SentiSense({ apiKey: "ssk_free" });
    await expect(client.stocks.getAISummary("AAPL")).rejects.toThrow(AuthenticationError);
  });

  it("throws NotFoundError on 404", async () => {
    mockFetch.mockResolvedValueOnce(errorResponse(404, { message: "Not found" }));

    const client = new SentiSense({ apiKey: "ssk_test" });
    await expect(client.stocks.getProfile("INVALID")).rejects.toThrow(NotFoundError);
  });

  it("throws RateLimitError on 429", async () => {
    mockFetch.mockResolvedValueOnce(
      errorResponse(429, { error: "quota_exceeded", message: "Rate limit exceeded" }),
    );

    const client = new SentiSense({ apiKey: "ssk_test", maxRetries: 0 });
    await expect(client.stocks.list()).rejects.toThrow(RateLimitError);
  });

  it("throws APIError on other errors", async () => {
    mockFetch.mockResolvedValueOnce(errorResponse(500, { message: "Internal error" }));

    const client = new SentiSense({ apiKey: "ssk_test", maxRetries: 0 });
    await expect(client.stocks.list()).rejects.toThrow(APIError);
  });

  it("includes status and code on error", async () => {
    mockFetch.mockResolvedValueOnce(
      errorResponse(429, { error: "quota_exceeded", message: "Slow down" }),
    );

    const client = new SentiSense({ apiKey: "ssk_test", maxRetries: 0 });
    try {
      await client.stocks.list();
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(RateLimitError);
      const err = e as RateLimitError;
      expect(err.status).toBe(429);
      expect(err.code).toBe("quota_exceeded");
      expect(err.message).toBe("Slow down");
    }
  });

  it("throws SentiSenseError on network failure", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("fetch failed"));

    const client = new SentiSense({ apiKey: "ssk_test", maxRetries: 0 });
    await expect(client.stocks.list()).rejects.toThrow(SentiSenseError);
  });

  it("throws SentiSenseError on timeout", async () => {
    mockFetch.mockImplementationOnce(
      () => new Promise((_, reject) => {
        setTimeout(() => reject(new DOMException("Aborted", "AbortError")), 10);
      }),
    );

    const client = new SentiSense({ apiKey: "ssk_test", timeout: 1, maxRetries: 0 });
    await expect(client.stocks.list()).rejects.toThrow(SentiSenseError);
  });
});

describe("Retry-After handling", () => {
  // `Retry-After` is vendor- and attacker-controlled. A huge value used to strand the
  // caller for its full duration, and an HTTP-date (legal per RFC) parsed to NaN, which
  // compared false against every threshold and retried instantly in a busy loop.

  function acceptedResponse(retryAfter?: string): Response {
    return new Response(null, {
      status: 202,
      headers: retryAfter ? { "Retry-After": retryAfter } : {},
    });
  }

  it("caps an oversized Retry-After on a deep-history 202", async () => {
    const c = new SentiSense({ apiKey: "ssk_test", maxRetries: 0 });
    mockFetch.mockResolvedValueOnce(acceptedResponse("86400"));

    await expect(c.stocks.getChart("AAPL", { timeframe: "MAX" })).rejects.toMatchObject({
      retryAfter: 30,
    });
  });

  it("falls back rather than yielding NaN when Retry-After is an HTTP-date", async () => {
    const c = new SentiSense({ apiKey: "ssk_test", maxRetries: 0 });
    mockFetch.mockResolvedValueOnce(acceptedResponse("Wed, 21 Oct 2026 07:28:00 GMT"));

    await expect(c.stocks.getChart("AAPL", { timeframe: "MAX" })).rejects.toMatchObject({
      retryAfter: 3,
    });
  });
});

describe("503 Service Unavailable", () => {
  // A 503 carries Retry-After for the same reason a 429 does: the server knows when it
  // expects capacity back and the client does not. Guessing with exponential backoff
  // retries into a server that is still saturated, and spends another of the caller's
  // requests doing it.

  function unavailable(retryAfter?: string): Response {
    return new Response(JSON.stringify({ message: "Temporarily unavailable" }), {
      status: 503,
      headers: {
        "Content-Type": "application/json",
        ...(retryAfter ? { "Retry-After": retryAfter } : {}),
      },
    });
  }

  it("waits exactly as long as the server asked, then succeeds", async () => {
    vi.useFakeTimers();
    try {
      const c = new SentiSense({ apiKey: "ssk_test", maxRetries: 1 });
      mockFetch
        .mockResolvedValueOnce(unavailable("7"))
        .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

      const pending = c.get("/api/v1/x");
      await vi.advanceTimersByTimeAsync(7000);
      await expect(pending).resolves.toMatchObject({ ok: true });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("hands the caller the server's own figure when it exceeds the wait budget", async () => {
    const c = new SentiSense({ apiKey: "ssk_test", maxRetries: 1 });
    mockFetch.mockResolvedValueOnce(unavailable("600"));

    // Unclamped on purpose: the point of the error is to let a batch job keep what it
    // already fetched and resume later, which needs the real number.
    await expect(c.get("/api/v1/x")).rejects.toMatchObject({
      name: "TemporarilyUnavailableError",
      retryAfter: 600,
      status: 503,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe("RateLimitError.retryAfter", () => {
  // The same header hostility as above, but on the value handed to the caller. The 202
  // path clamped it and the 429 path did not, so `error.retryAfter` could surface a raw
  // 86400 or a NaN: `setTimeout(fn, NaN)` fires on the next tick, turning a caller's
  // polite backoff into a hot loop against an endpoint that just asked it to stop.

  function limited(retryAfter?: string): Response {
    return new Response(JSON.stringify({ error: "quota_exceeded", message: "Slow down" }), {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        ...(retryAfter ? { "Retry-After": retryAfter } : {}),
      },
    });
  }

  async function retryAfterOf(header?: string): Promise<number | undefined> {
    const c = new SentiSense({ apiKey: "ssk_test", maxRetries: 0 });
    mockFetch.mockResolvedValueOnce(limited(header));
    try {
      await c.stocks.list();
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(RateLimitError);
      return (e as RateLimitError).retryAfter;
    }
  }

  it("passes a sane value through unchanged", async () => {
    expect(await retryAfterOf("12")).toBe(12);
  });

  it("caps an oversized value at the rate-limit ceiling", async () => {
    expect(await retryAfterOf("86400")).toBe(120);
  });

  it("raises a zero to the floor, so a retry is never instant", async () => {
    expect(await retryAfterOf("0")).toBe(0.5);
  });

  it("is undefined, never NaN, when Retry-After is an HTTP-date", async () => {
    const value = await retryAfterOf("Wed, 21 Oct 2026 07:28:00 GMT");
    expect(value).toBeUndefined();
    expect(Number.isNaN(value as number)).toBe(false);
  });

  it("is undefined when the server sends no Retry-After at all", async () => {
    expect(await retryAfterOf()).toBeUndefined();
  });
});

describe("two kinds of 429", () => {
  // The per-minute limit clears in a minute, so the client waits and retries. The monthly
  // allowance does not clear until next month and carries no Retry-After, so retrying it
  // only stalls the caller for minutes before the same error arrives.

  const QUOTA_MESSAGE =
    "Monthly API request quota exceeded for your current plan. It resets on the 1st of next " +
    "month. PRO raises this: https://app.sentisense.ai/pricing";

  function quotaResponse(): Response {
    return new Response(JSON.stringify({ error: "quota_exceeded", message: QUOTA_MESSAGE }), {
      status: 429,
      headers: { "Content-Type": "application/json" },
    });
  }

  function perMinuteResponse(retryAfter = "60"): Response {
    return new Response(
      JSON.stringify({ error: "rate_limit_exceeded", message: "Rate limit exceeded" }),
      {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": retryAfter },
      },
    );
  }

  it("throws a monthly-quota 429 on the first response with the server's message", async () => {
    const c = new SentiSense({ apiKey: "ssk_test" }); // default retries
    mockFetch.mockResolvedValueOnce(quotaResponse());

    try {
      await c.stocks.list();
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(RateLimitError);
      expect(e).toBeInstanceOf(SentiSenseError);
      const err = e as RateLimitError;
      expect(err.status).toBe(429);
      expect(err.code).toBe("quota_exceeded");
      expect(err.message).toBe(QUOTA_MESSAGE);
      expect(err.retryAfter).toBeUndefined();
    }
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("does not retry a monthly-quota 429 even if it carries a Retry-After", async () => {
    const c = new SentiSense({ apiKey: "ssk_test", maxRetries: 3 });
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "quota_exceeded", message: QUOTA_MESSAGE }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": "60" },
      }),
    );

    await expect(c.stocks.list()).rejects.toMatchObject({
      name: "RateLimitError",
      code: "quota_exceeded",
      message: QUOTA_MESSAGE,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("does not retry a temporary key's daily limit either", async () => {
    // Its Retry-After runs to midnight UTC; waiting inside the process cannot clear it.
    const c = new SentiSense({ apiKey: "ssk_test", maxRetries: 3 });
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: "key_limit_reached", message: "This temporary key has used its requests for today." }),
        { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "9000" } },
      ),
    );

    await expect(c.stocks.list()).rejects.toMatchObject({ name: "RateLimitError", code: "key_limit_reached" });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("still waits out and retries a per-minute 429", async () => {
    vi.useFakeTimers();
    try {
      const c = new SentiSense({ apiKey: "ssk_test", maxRetries: 2 });
      mockFetch
        .mockResolvedValueOnce(perMinuteResponse("60"))
        .mockResolvedValueOnce(jsonResponse(["AAPL"]));

      const pending = c.stocks.list();
      await vi.advanceTimersByTimeAsync(60_000);
      await expect(pending).resolves.toEqual(["AAPL"]);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("throws a per-minute 429 once retries are used up", async () => {
    vi.useFakeTimers();
    try {
      const c = new SentiSense({ apiKey: "ssk_test", maxRetries: 1 });
      mockFetch
        .mockResolvedValueOnce(perMinuteResponse("5"))
        .mockResolvedValueOnce(perMinuteResponse("5"));

      const pending = c.stocks.list();
      const assertion = expect(pending).rejects.toMatchObject({
        name: "RateLimitError",
        code: "rate_limit_exceeded",
        retryAfter: 5,
      });
      await vi.advanceTimersByTimeAsync(5_000);
      await assertion;
      expect(mockFetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps retrying a 429 whose body is not JSON", async () => {
    vi.useFakeTimers();
    try {
      const c = new SentiSense({ apiKey: "ssk_test", maxRetries: 1 });
      mockFetch
        .mockResolvedValueOnce(
          new Response("Too Many Requests", { status: 429, headers: { "Retry-After": "2" } }),
        )
        .mockResolvedValueOnce(jsonResponse(["AAPL"]));

      const pending = c.stocks.list();
      await vi.advanceTimersByTimeAsync(2_000);
      await expect(pending).resolves.toEqual(["AAPL"]);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("API key from the environment", () => {
  async function sentKey(client: SentiSense): Promise<string | undefined> {
    mockFetch.mockResolvedValueOnce(jsonResponse(["AAPL"]));
    await client.stocks.list();
    const [, init] = mockFetch.mock.calls[mockFetch.mock.calls.length - 1];
    return init.headers["X-SentiSense-API-Key"];
  }

  it("uses SENTISENSE_API_KEY when apiKey is omitted", async () => {
    vi.stubEnv("SENTISENSE_API_KEY", "ssk_from_env");
    expect(await sentKey(new SentiSense())).toBe("ssk_from_env");
  });

  it("prefers an explicit apiKey over the environment", async () => {
    vi.stubEnv("SENTISENSE_API_KEY", "ssk_from_env");
    expect(await sentKey(new SentiSense({ apiKey: "ssk_explicit" }))).toBe("ssk_explicit");
  });

  it("treats an empty apiKey as omitted", async () => {
    vi.stubEnv("SENTISENSE_API_KEY", "ssk_from_env");
    expect(await sentKey(new SentiSense({ apiKey: "" }))).toBe("ssk_from_env");
  });

  it("sends no key for apiKey: null even when the environment has one", async () => {
    vi.stubEnv("SENTISENSE_API_KEY", "ssk_from_env");
    expect(await sentKey(new SentiSense({ apiKey: null }))).toBeUndefined();
  });

  it("refuses to construct without a key, naming the variable and URL", () => {
    let err: unknown;
    try {
      new SentiSense();
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AuthenticationError);
    expect(err).toBeInstanceOf(SentiSenseError);
    expect((err as AuthenticationError).status).toBeUndefined();
    expect((err as Error).message).toContain("SENTISENSE_API_KEY");
    expect((err as Error).message).toContain("https://app.sentisense.ai/get-api-key");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("refuses an empty or whitespace key from the environment too", () => {
    vi.stubEnv("SENTISENSE_API_KEY", "   ");
    expect(() => new SentiSense()).toThrow(AuthenticationError);
    expect(() => new SentiSense({ apiKey: "" })).toThrow(AuthenticationError);
  });

  it("builds a keyless client for apiKey: null and names the variable and URL on a 401", async () => {
    const client = new SentiSense({ apiKey: null, maxRetries: 0 });
    mockFetch.mockResolvedValueOnce(errorResponse(401, { message: "Unauthorized" }));
    const err = await client.stocks.list().catch((e) => e);
    expect(err).toBeInstanceOf(AuthenticationError);
    expect(err.message).toContain("SENTISENSE_API_KEY");
    expect(err.message).toContain("https://app.sentisense.ai/get-api-key");
  });

  it("leaves the 401 message alone when a key was sent", async () => {
    const client = new SentiSense({ apiKey: "bad", maxRetries: 0 });
    mockFetch.mockResolvedValueOnce(errorResponse(401, { message: "Unauthorized" }));
    const err = await client.stocks.list().catch((e) => e);
    expect(err.message).toBe("Unauthorized");
  });

  it("does not crash when process is undefined: it reads no key and says so", async () => {
    vi.stubEnv("SENTISENSE_API_KEY", "ssk_from_env");
    const realProcess = globalThis.process;
    vi.stubGlobal("process", undefined);
    let err: unknown;
    try {
      new SentiSense();
    } catch (e) {
      err = e;
    } finally {
      vi.stubGlobal("process", realProcess);
    }
    // No environment to read, so no key: the constructor says so instead of crashing.
    expect(err).toBeInstanceOf(AuthenticationError);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe("error.body", () => {
  // The client used to keep only `error` and `message`, so the rest of an error body (the
  // coverage block on a 404, the upgrade block on a free key's 429) was unreachable.

  async function thrown(promise: Promise<unknown>): Promise<SentiSenseError> {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(SentiSenseError);
      return error as SentiSenseError;
    }
    throw new Error("expected the call to throw");
  }

  it("keeps a 404's suggestions and coverage block", async () => {
    const body = {
      error: "not_found",
      message: "No company profile found for ticker: XYZQ",
      suggestions: [],
      coverage: {
        message: "We don't cover XYZQ yet.",
        coveredTickersUrl: "https://app.sentisense.ai/api/v1/stocks",
        docsUrl: "https://sentisense.ai/docs/api/#two-kinds-of-404-on-a-per-ticker-endpoint",
      },
    };
    mockFetch.mockResolvedValueOnce(jsonResponse(body, 404));

    const err = await thrown(new SentiSense({ apiKey: "ssk_test" }).stocks.getProfile("XYZQ"));
    expect(err).toBeInstanceOf(NotFoundError);
    expect(err.code).toBe("not_found");
    expect(err.message).toBe(body.message);
    expect(err.body).toEqual(body);
    expect(err.body?.coverage?.coveredTickersUrl).toBe("https://app.sentisense.ai/api/v1/stocks");
    expect(err.body?.suggestions).toEqual([]);
  });

  it("reads coverage.didYouMean when the server suggests a spelling", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(
        {
          error: "entity_not_found",
          message: "Unknown symbol 'BRK/B'.",
          suggestions: [{ name: "Berkshire Hathaway", urlSlug: "berkshire-hathaway", ticker: "BRK.B" }],
          coverage: { message: "We don't cover BRK/B as spelled. Try BRK.B.", didYouMean: "BRK.B" },
        },
        404,
      ),
    );

    const err = await thrown(new SentiSense({ apiKey: "ssk_test" }).analyst.consensus("BRK/B"));
    expect(err.body?.coverage?.didYouMean).toBe("BRK.B");
    expect(err.body?.suggestions?.[0]?.ticker).toBe("BRK.B");
  });

  it("keeps a free key's 429 upgrade block", async () => {
    const upgrade = {
      plan: "PRO",
      message: "PRO allows 300 requests/minute with no monthly cap.",
      requestsPerMinute: 300,
      unlimitedMonthlyRequests: true,
      url: "https://app.sentisense.ai/pricing",
    };
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ error: "rate_limit_exceeded", message: "Rate limit exceeded", upgrade }, 429),
    );

    const err = await thrown(new SentiSense({ apiKey: "ssk_free", maxRetries: 0 }).stocks.list());
    expect(err).toBeInstanceOf(RateLimitError);
    expect(err.code).toBe("rate_limit_exceeded");
    expect(err.body?.upgrade).toEqual(upgrade);
    expect(err.body?.upgrade?.requestsPerMinute).toBe(300);
  });

  it("keeps the body on a monthly-allowance 429, thrown without a retry", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(
        { error: "quota_exceeded", message: "Monthly quota used", upgrade: { plan: "PRO" } },
        429,
      ),
    );

    const err = await thrown(new SentiSense({ apiKey: "ssk_free" }).stocks.list());
    expect(err.body?.upgrade?.plan).toBe("PRO");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the body on 401 and on other statuses", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ error: "invalid_api_key", message: "Invalid API key" }, 401),
    );
    const auth = await thrown(new SentiSense({ apiKey: "bad" }).stocks.list());
    expect(auth).toBeInstanceOf(AuthenticationError);
    expect(auth.body).toEqual({ error: "invalid_api_key", message: "Invalid API key" });

    mockFetch.mockResolvedValueOnce(
      jsonResponse({ error: "invalid_filter", message: "Unknown key", zzUnknown: 1 }, 400),
    );
    const other = await thrown(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());
    expect(other).toBeInstanceOf(APIError);
    expect(other.body?.zzUnknown).toBe(1);
  });

  it("keeps the body on a 503 whose wait exceeds the client's budget", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Temporarily unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json", "Retry-After": "600" },
      }),
    );

    const err = await thrown(new SentiSense({ apiKey: "ssk_test", maxRetries: 1 }).stocks.list());
    expect(err.name).toBe("TemporarilyUnavailableError");
    expect(err.code).toBeUndefined();
    expect(err.body).toEqual({ message: "Temporarily unavailable" });
  });

  it("is undefined when the body is not a JSON object", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response("<!doctype html><title>HTTP Status 400 - Bad Request</title>", {
        status: 400,
        statusText: "Bad Request",
        headers: { "Content-Type": "text/html" },
      }),
    );
    const html = await thrown(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());
    expect(html.body).toBeUndefined();
    expect(html.message).toBe("Bad Request");

    mockFetch.mockResolvedValueOnce(jsonResponse(["not", "an", "object"], 500));
    const array = await thrown(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());
    expect(array.body).toBeUndefined();

    mockFetch.mockRejectedValueOnce(new TypeError("fetch failed"));
    const network = await thrown(new SentiSense({ apiKey: "ssk_test", maxRetries: 0 }).stocks.list());
    expect(network.body).toBeUndefined();
  });

  it("keeps every constructor signature working for errors built by hand", () => {
    expect(new NotFoundError("gone", "not_found").body).toBeUndefined();
    expect(new APIError("bad", 400, "invalid").status).toBe(400);
    expect(new RateLimitError("slow", "rate_limit_exceeded", 5).retryAfter).toBe(5);
    expect(new AuthenticationError("no", 401).code).toBeUndefined();
    expect(new SentiSenseError("plain").body).toBeUndefined();
    expect(new NotFoundError("gone", "not_found", { coverage: { message: "m" } }).body?.coverage?.message).toBe("m");
  });
});
