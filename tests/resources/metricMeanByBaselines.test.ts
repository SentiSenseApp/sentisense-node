import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import SentiSense, {
  SentiSenseError,
  type MetricBaseline,
  type MetricBaselineDay,
  type MetricBaselines,
  type MetricBaselineType,
  type MetricDimension,
  type MetricMeanByOptions,
} from "../../src/index.js";

/** Metric mean-by and baselines. The fixture is a trimmed live capture. */

const mockFetch = vi.fn();
const client = new SentiSense({ apiKey: "ssk_test", maxRetries: 0 });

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

function requestedUrl(call = 0): URL {
  return new URL(String(mockFetch.mock.calls[call][0]));
}

const FIXTURE = JSON.parse(
  readFileSync(
    fileURLToPath(new URL("../fixtures/metric_mean_by_baselines_live.json", import.meta.url)),
    "utf8",
  ),
);

describe("entityMetrics.getMeanBy", () => {
  it("reads the mean-by route with the dimension in the path and no query by default", async () => {
    respond(FIXTURE.meanBySource);
    const result = await client.entityMetrics.getMeanBy("AAPL", "sentiment", "source");
    const url = requestedUrl();
    expect(url.pathname).toBe("/api/v2/metrics/entity/AAPL/metric/sentiment/mean-by/source");
    expect([...url.searchParams.keys()]).toEqual([]);
    expect(result).toEqual(FIXTURE.meanBySource);
    expect(typeof result.News).toBe("number");
  });

  it("forwards the window and the mentions weighting", async () => {
    respond(FIXTURE.meanBySourceWeighted);
    const result = await client.entityMetrics.getMeanBy("Tim-Cook", "sentiment", "publisher", {
      startTime: 1795996800000,
      endTime: 1796601600000,
      weighting: "mentions",
    });
    const url = requestedUrl();
    expect(url.pathname).toBe("/api/v2/metrics/entity/Tim-Cook/metric/sentiment/mean-by/publisher");
    expect(url.searchParams.get("startTime")).toBe("1795996800000");
    expect(url.searchParams.get("endTime")).toBe("1796601600000");
    expect(url.searchParams.get("weighting")).toBe("mentions");
    expect(result).toEqual(FIXTURE.meanBySourceWeighted);
  });

  it("forwards one end of the window alone", async () => {
    respond({});
    const result = await client.entityMetrics.getMeanBy("AAPL", "mentions", "type", { endTime: 1796601600000 });
    const url = requestedUrl();
    expect([...url.searchParams.keys()]).toEqual(["endTime"]);
    expect(result).toEqual({});
  });

  it.each([
    ["symbol", () => client.entityMetrics.getMeanBy(" ", "sentiment", "source")],
    ["metricType", () => client.entityMetrics.getMeanBy("AAPL", ".." as never, "source")],
    ["dimension", () => client.entityMetrics.getMeanBy("AAPL", "sentiment", "" as never)],
  ])("refuses an empty or dot %s before any request", async (arg, call) => {
    await expect(call()).rejects.toThrow(SentiSenseError);
    await expect(call()).rejects.toThrow(`entityMetrics.getMeanBy: ${arg}`);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("types the result and the options", () => {
    expectTypeOf(client.entityMetrics.getMeanBy).returns.resolves.toEqualTypeOf<Record<string, number>>();
    expectTypeOf<MetricDimension>().toEqualTypeOf<"source" | "publisher" | "type">();
    expectTypeOf<MetricMeanByOptions["weighting"]>().toEqualTypeOf<"mentions" | undefined>();
  });
});

describe("entityMetrics.getBaselines", () => {
  it("reads the baselines route and passes the response through", async () => {
    respond(FIXTURE.baselines);
    const result = await client.entityMetrics.getBaselines("AAPL", "sentiment");
    const url = requestedUrl();
    expect(url.pathname).toBe("/api/v2/metrics/entity/AAPL/baselines/sentiment");
    expect([...url.searchParams.keys()]).toEqual([]);
    expect(result).toEqual(FIXTURE.baselines);
  });

  it("exposes the documented fields on the live shape", async () => {
    respond(FIXTURE.baselines);
    const result = await client.entityMetrics.getBaselines("AAPL", "sentiment");
    expect(result.metricType).toBe("sentiment");
    expect(result.defaultBaseline).toBe("HISTORICAL_WEEKLY");
    expect(result.showByDefault).toBe(true);
    expect(result.availableBaselines).toEqual(["HISTORICAL_WEEKLY", "PEER_WEEKLY"]);

    const historical = result.baselines.HISTORICAL_WEEKLY as MetricBaseline;
    expect(historical.baselineType).toBe("HISTORICAL_WEEKLY");
    expect(historical.peerGroup).toBeNull();
    expect(typeof historical.lastUpdated).toBe("number");
    const week = historical.weeklyData[0];
    expect(week.weekOf).toMatch(/^\d{4}-W\d{2}$/);
    expect(typeof week.averageValue).toBe("number");
    expect(typeof week.dataPoints).toBe("number");
    expect(typeof week.weekStartTimestamp).toBe("number");
    const day = week.dailyData?.[0] as MetricBaselineDay;
    expect(day.dayOfWeek).toBe("SATURDAY");
    expect(typeof day.baselineValue).toBe("number");
    expect(typeof day.dataPoints).toBe("number");
    expect(day.hasReliableData).toBe(true);

    expect(result.baselines.PEER_WEEKLY?.peerGroup).toBe("peers");
  });

  it("keeps fields the type does not declare", async () => {
    respond(FIXTURE.baselines);
    const result = await client.entityMetrics.getBaselines("AAPL", "sentiment");
    const day = result.baselines.HISTORICAL_WEEKLY?.weeklyData[0].dailyData?.[0];
    expect(day?.["dayName"]).toBe("Saturday");
  });

  it("returns an empty set when no baseline has been computed", async () => {
    respond(FIXTURE.baselinesEmpty);
    const result = await client.entityMetrics.getBaselines("AAPL", "sentisense_score");
    expect(result.baselines).toEqual({});
    expect(result.availableBaselines).toEqual([]);
  });

  it.each([
    ["symbol", () => client.entityMetrics.getBaselines("", "sentiment")],
    ["metricType", () => client.entityMetrics.getBaselines("AAPL", "." as never)],
  ])("refuses an empty or dot %s before any request", async (arg, call) => {
    await expect(call()).rejects.toThrow(`entityMetrics.getBaselines: ${arg}`);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("types the response", () => {
    expectTypeOf(client.entityMetrics.getBaselines).returns.resolves.toEqualTypeOf<MetricBaselines>();
    expectTypeOf<MetricBaselines["baselines"]>().toEqualTypeOf<
      Partial<Record<MetricBaselineType, MetricBaseline>>
    >();
    expectTypeOf<MetricBaseline["peerGroup"]>().toEqualTypeOf<string | null>();
    expectTypeOf<MetricBaselineDay["baselineValue"]>().toEqualTypeOf<number>();
  });
});
