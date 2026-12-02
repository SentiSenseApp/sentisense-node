import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import SentiSense, {
  type FundamentalsPe,
  type FundamentalsPeFiscalYear,
  type GetFundamentalsPeOptions,
} from "../../src/index.js";

const mockFetch = vi.fn();
const client = new SentiSense({ apiKey: "ssk_test" });

beforeEach(() => vi.stubGlobal("fetch", mockFetch));
afterEach(() => {
  vi.unstubAllGlobals();
  mockFetch.mockReset();
});

function respond(payload: unknown) {
  mockFetch.mockResolvedValueOnce(
    new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

function requestedUrl(): URL {
  return new URL(String(mockFetch.mock.calls[0][0]));
}

// Synthetic values in the live shape: a quarterly answer with both fiscal-year blocks, a weekly
// answer as a free key gets it outside the sample companies (no fy1 or fy2 key, points without
// period fields, no range because dates were sent), and a fund, which has no statements.
const FIXTURES = JSON.parse(
  readFileSync(fileURLToPath(new URL("../fixtures/fundamentals_pe.json", import.meta.url)), "utf8"),
) as { quarterly: FundamentalsPe; weekly_free_key: FundamentalsPe; fund: FundamentalsPe };

const PERIOD_KEYS = ["fiscalYear", "fiscalPeriod", "periodEndDate", "filingDate", "q4Derived"];

describe("stocks.getFundamentalsPe", () => {
  it("sends only the ticker when no options are given", async () => {
    respond(FIXTURES.quarterly);
    await client.stocks.getFundamentalsPe("EXMP");
    const url = requestedUrl();
    expect(url.pathname).toBe("/api/v1/stocks/fundamentals/pe");
    expect([...url.searchParams.entries()]).toEqual([["ticker", "EXMP"]]);
  });

  it("forwards interval and range", async () => {
    respond(FIXTURES.quarterly);
    await client.stocks.getFundamentalsPe("EXMP", { interval: "annual", range: "10Y" });
    const url = requestedUrl();
    expect(url.searchParams.get("interval")).toBe("annual");
    expect(url.searchParams.get("range")).toBe("10Y");
  });

  it("sends a date window as from and to", async () => {
    respond(FIXTURES.weekly_free_key);
    await client.stocks.getFundamentalsPe("EXMPL", {
      interval: "weekly",
      from: "2026-11-01",
      to: "2026-11-28",
    });
    const url = requestedUrl();
    expect(url.searchParams.get("from")).toBe("2026-11-01");
    expect(url.searchParams.get("to")).toBe("2026-11-28");
    expect(url.searchParams.has("range")).toBe(false);
  });

  it("returns the response as received, typed", async () => {
    respond(FIXTURES.quarterly);
    const pe = await client.stocks.getFundamentalsPe("EXMP");
    expectTypeOf(pe).toEqualTypeOf<FundamentalsPe>();
    expect(pe).toEqual(FIXTURES.quarterly);
    expect(pe.trailing.peRatio).toBe(30.0);
    expect(pe.forward.fy1?.estimateMean).toBe(7.8);
    expect(pe.history.points[0].periodEndDate).toBe("2025-09-27");
    expect(Object.prototype.hasOwnProperty.call(pe.history.points[1], "filingDate")).toBe(false);
  });

  it("types the PRO fiscal years as optional, and a free key's answer has none", async () => {
    expectTypeOf<FundamentalsPe["forward"]["fy1"]>().toEqualTypeOf<
      FundamentalsPeFiscalYear | null | undefined
    >();
    respond(FIXTURES.weekly_free_key);
    const pe = await client.stocks.getFundamentalsPe("EXMPL");
    expect("fy1" in pe.forward).toBe(false);
    expect("fy2" in pe.forward).toBe(false);
    expect(pe.trailing.notMeaningful).toBe(true);
    expect(pe.trailing.peRatio).toBeNull();
    expect(pe.history.range).toBeNull();
    for (const point of pe.history.points) {
      for (const key of PERIOD_KEYS) {
        expect(Object.prototype.hasOwnProperty.call(point, key)).toBe(false);
      }
    }
  });

  it("answers a fund with reasons, not an error", async () => {
    respond(FIXTURES.fund);
    const pe = await client.stocks.getFundamentalsPe("EXMPF");
    expect(pe.trailing.unavailableReason).toBe("NO_STATEMENTS");
    expect(pe.forward.unavailableReason).toBe("NO_ESTIMATES");
    expect(pe.history.points).toEqual([]);
    expect(pe.history.firstDate).toBeNull();
  });

  it("refuses range together with from or to in the types", () => {
    const ok: GetFundamentalsPeOptions[] = [
      {},
      { interval: "daily" },
      { range: "MAX" },
      { from: "2026-01-01" },
      { from: "2026-01-01", to: "2026-06-30", interval: "weekly" },
    ];
    expect(ok).toHaveLength(5);
    // @ts-expect-error range cannot be combined with from
    const withFrom: GetFundamentalsPeOptions = { range: "1Y", from: "2026-01-01" };
    // @ts-expect-error range cannot be combined with to
    const withTo: GetFundamentalsPeOptions = { range: "1Y", to: "2026-06-30" };
    // @ts-expect-error interval takes daily, weekly, quarterly or annual
    const badInterval: GetFundamentalsPeOptions = { interval: "monthly" };
    expect([withFrom, withTo, badInterval]).toHaveLength(3);
  });
});
