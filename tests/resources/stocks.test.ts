import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SentiSense, { type EtfMembership, type StockEntity, type StockGraph } from "../../src/index.js";

const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

const client = new SentiSense({ apiKey: "ssk_test" });

describe("stocks.list", () => {
  it("calls GET /api/v1/stocks", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(["AAPL", "NVDA"]));
    const result = await client.stocks.list();
    expect(result).toEqual(["AAPL", "NVDA"]);
    expect(mockFetch.mock.calls[0][0]).toContain("/api/v1/stocks");
  });
});

describe("stocks.getPrice", () => {
  it("reads the optional cache expiration in seconds", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ ticker: "AAPL", expiresEpochSecond: 1792512000 }));
    const price = await client.stocks.getPrice("AAPL");
    const expiry: number | undefined = price.expiresEpochSecond;
    expect(expiry).toBe(1792512000);
  });

  it("passes ticker as query param", async () => {
    const mockPrice = { ticker: "AAPL", price: 195.5, change: 2.3, changePercent: 1.19 };
    mockFetch.mockResolvedValueOnce(jsonResponse(mockPrice));
    const result = await client.stocks.getPrice("AAPL");
    expect(result).toEqual(mockPrice);
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("/api/v1/stocks/price");
    expect(url).toContain("ticker=AAPL");
  });

  it("reads the listing lifecycle fields without a cast", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        ticker: "TWTR",
        currentPrice: 54.2,
        change: 0,
        changePercent: 0,
        previousClose: 54.2,
        volume: 0,
        timestamp: 1667174400000,
        listingStatus: "DELISTED",
        delistedDate: "2022-10-27",
        delistingReason: "take_private",
      }),
    );
    const result = await client.stocks.getPrice("TWTR");
    expect(result.listingStatus).toBe("DELISTED");
    expect(result.delistedDate).toBe("2022-10-27");
    expect(result.delistingReason).toBe("take_private");
  });

  it("leaves the listing lifecycle fields undefined for an ordinarily listed stock", async () => {
    // The overwhelming majority of responses omit all three keys.
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ ticker: "AAPL", currentPrice: 313.33, timestamp: 1754611200000 }),
    );
    const result = await client.stocks.getPrice("AAPL");
    expect(result.listingStatus).toBeUndefined();
    expect(result.delistedDate).toBeUndefined();
    expect(result.delistingReason).toBeUndefined();
  });
});

describe("stocks.getPrices", () => {
  it("joins tickers with comma", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}));
    await client.stocks.getPrices(["AAPL", "NVDA", "TSLA"]);
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("tickers=AAPL%2CNVDA%2CTSLA");
  });
});

describe("stocks.getProfile", () => {
  it("includes ticker in path", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ ticker: "AAPL", name: "Apple" }));
    await client.stocks.getProfile("AAPL");
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("/api/v1/stocks/AAPL/profile");
  });
});

describe("stocks.getChart", () => {
  it("passes timeframe option", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    await client.stocks.getChart("AAPL", { timeframe: "6M" });
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("ticker=AAPL");
    expect(url).toContain("timeframe=6M");
  });

  it("wraps the bare-array wire response as { ticker, timeframe, data }", async () => {
    const bars = [{ date: "2025-01-02", open: 1, high: 2, low: 1, close: 2, volume: 100 }];
    mockFetch.mockResolvedValueOnce(jsonResponse(bars));
    const result = await client.stocks.getChart("AAPL", { timeframe: "6M" });
    expect(result).toEqual({ ticker: "AAPL", timeframe: "6M", data: bars });
  });

  it("defaults timeframe to 1M when omitted", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    const result = await client.stocks.getChart("AAPL");
    expect(result.timeframe).toBe("1M");
  });
});

describe("stocks.getFundamentals", () => {
  it("passes all options as query params", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}));
    await client.stocks.getFundamentals("AAPL", {
      timeframe: "annual",
      fiscalPeriod: "Q1",
      fiscalYear: 2025,
    });
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("ticker=AAPL");
    expect(url).toContain("timeframe=annual");
    expect(url).toContain("fiscalPeriod=Q1");
    expect(url).toContain("fiscalYear=2025");
  });
});

describe("stocks.getMarketStatus", () => {
  it("calls GET /api/v1/stocks/market-status", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ status: "open" }));
    const result = await client.stocks.getMarketStatus();
    expect(result.status).toBe("open");
  });
});

describe("stocks.getImages", () => {
  it("joins tickers and passes forced option", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}));
    await client.stocks.getImages(["AAPL", "NVDA"], { forced: true });
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("tickers=AAPL%2CNVDA");
    expect(url).toContain("forced=true");
  });
});

describe("stocks.getSimilar", () => {
  it("includes ticker in path and limit in params", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    await client.stocks.getSimilar("AAPL", { limit: 3 });
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("/api/v1/stocks/AAPL/similar");
    expect(url).toContain("limit=3");
  });
});

describe("stocks.getEtfs", () => {
  const rows = [
    { etfTicker: "XLK", etfName: "Technology Select Sector SPDR Fund", weightPct: 14.2, asOfDate: "2026-01-15" },
    { etfTicker: "VGT", etfName: "Vanguard Information Technology ETF", weightPct: 9.8 },
  ];

  it("calls the path for the ticker and returns camelCase rows as-is", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(rows));
    const result: EtfMembership[] = await client.stocks.getEtfs("NVDA");
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("/api/v1/stocks/NVDA/etfs");
    expect(url).not.toContain("limit");
    expect(result).toEqual(rows);
    expect(result[1].asOfDate).toBeUndefined();
  });

  it("passes limit as a query param", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    await client.stocks.getEtfs("NVDA", { limit: 3 });
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("/api/v1/stocks/NVDA/etfs");
    expect(url).toContain("limit=3");
  });

  it("keeps a dotted share-class ticker intact", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    await client.stocks.getEtfs("brk.b");
    expect(mockFetch.mock.calls[0][0]).toContain("/api/v1/stocks/brk.b/etfs");
  });

  it("resolves to an empty array when no tracked fund holds the stock", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    expect(await client.stocks.getEtfs("ZZZZ")).toEqual([]);
  });
});

describe("stocks.getAISummary", () => {
  it("passes depth option", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}));
    await client.stocks.getAISummary("AAPL", { depth: "deep" });
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("/api/v1/stocks/AAPL/ai-summary");
    expect(url).toContain("depth=deep");
  });

  it("drops the deprecated forceRefresh option instead of sending it", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}));
    await client.stocks.getAISummary("AAPL", { depth: "deep", forceRefresh: true });
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("depth=deep");
    expect(url).not.toContain("forceRefresh");
  });
});

describe("stocks.getShortInterest", () => {
  it("passes ticker as query param", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({}));
    await client.stocks.getShortInterest("GME");
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("ticker=GME");
    expect(url).not.toContain("limit=");
  });

  it("sends limit when given and reads the data points without a cast", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        ticker: "AAPL",
        dataPoints: [
          { shortInterest: 128753092, daysToCover: 2.85, avgDailyVolume: 45135477, settlementDate: "2026-09-15" },
          { shortInterest: 139749097, daysToCover: 3.53, avgDailyVolume: 39537335, settlementDate: "2026-08-31" },
        ],
        count: 2,
      }),
    );
    const result = await client.stocks.getShortInterest("AAPL", { limit: 2 });
    expect(mockFetch.mock.calls[0][0] as string).toContain("limit=2");
    expect(result.count).toBe(2);
    // Newest first.
    expect(result.dataPoints[0].settlementDate).toBe("2026-09-15");
    expect(result.dataPoints[0].daysToCover).toBe(2.85);
  });

  it("returns an empty series for an unknown ticker", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ ticker: "ZZZZQ", dataPoints: [], count: 0 }));
    const result = await client.stocks.getShortInterest("ZZZZQ");
    expect(result.dataPoints).toEqual([]);
    expect(result.count).toBe(0);
  });
});

describe("stocks.getFloat", () => {
  it("reads the float fields, all null for an unknown ticker", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ ticker: "AAPL", freeFloat: 13521179933, freeFloatPercent: 92.1, effectiveDate: "2026-05-14" }),
    );
    const known = await client.stocks.getFloat("AAPL");
    expect(mockFetch.mock.calls[0][0] as string).toContain("/api/v1/stocks/float?ticker=AAPL");
    // Percentage points, not a fraction.
    expect(known.freeFloatPercent).toBe(92.1);

    mockFetch.mockResolvedValueOnce(
      jsonResponse({ ticker: "ZZZZQ", freeFloat: null, freeFloatPercent: null, effectiveDate: null }),
    );
    const unknown = await client.stocks.getFloat("ZZZZQ");
    expect(unknown.freeFloat).toBeNull();
    expect(unknown.effectiveDate).toBeNull();
  });
});

describe("stocks.getShortVolume", () => {
  it("sends limit when given and reads the data points without a cast", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        ticker: "AAPL",
        dataPoints: [{ shortVolume: 6527108, totalVolume: 15902818, shortVolumeRatio: 41.04, date: "2026-09-30" }],
        count: 1,
      }),
    );
    const result = await client.stocks.getShortVolume("AAPL", { limit: 1 });
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("/api/v1/stocks/short-volume");
    expect(url).toContain("ticker=AAPL");
    expect(url).toContain("limit=1");
    expect(result.dataPoints[0].shortVolumeRatio).toBe(41.04);
  });

  it("sends no limit by default", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ ticker: "AAPL", dataPoints: [], count: 0 }));
    await client.stocks.getShortVolume("AAPL");
    expect(mockFetch.mock.calls[0][0] as string).not.toContain("limit=");
  });
});

describe("stocks.getEntities", () => {
  it("reads the fields the API sends without a cast", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([
        {
          id: "e-1",
          displayName: "Tim Cook",
          type: "PERSON",
          relatedStock: "AAPL",
          iconUrl: null,
          title: "Executive Chairman",
          category: null,
          urlSlug: "Tim-Cook",
        },
      ]),
    );
    const [entity]: StockEntity[] = await client.stocks.getEntities("AAPL");
    expect(entity.displayName).toBe("Tim Cook");
    expect(entity.urlSlug).toBe("Tim-Cook");
    expect(entity.title).toBe("Executive Chairman");
    expect(entity.appId).toBeUndefined();
  });
});

// A real response captured from the live API.
function graphFixture(): StockGraph {
  return JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../fixtures/stock_graph_aapl_live.json", import.meta.url)),
      "utf8",
    ),
  );
}

describe("stocks.getGraph", () => {
  it("calls GET /api/v1/stocks/{TICKER}/graph with no params by default", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(graphFixture()));
    await client.stocks.getGraph("aapl");
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("/api/v1/stocks/AAPL/graph");
    expect(url).not.toContain("depth=");
    expect(url).not.toContain("cap=");
  });

  it("sends depth and cap", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(graphFixture()));
    await client.stocks.getGraph("AAPL", { depth: 2, cap: 20 });
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("depth=2");
    expect(url).toContain("cap=20");
  });

  it("reads the slug-keyed graph without a cast", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(graphFixture()));
    const graph = await client.stocks.getGraph("AAPL");
    expect(graph.root).toBe("Apple-Inc");
    expect(graph.counts.nodes).toBe(graph.nodes.length);
    expect(graph.counts.edges).toBe(graph.edges.length);
    const slugs = new Set(graph.nodes.map((node) => node.slug));
    for (const edge of graph.edges) {
      expect(slugs.has(edge.source)).toBe(true);
      expect(slugs.has(edge.target)).toBe(true);
    }
    const leads = graph.edges.find((edge) => edge.type === "LEADS");
    expect(typeof leads?.properties.role).toBe("string");
    expect(graph.groups.productFamilies[0].members.length).toBeGreaterThan(0);
  });

  it("carries no internal entity ids anywhere in the payload", () => {
    expect(JSON.stringify(graphFixture())).not.toContain("kb/");
  });
});

describe("stocks.getQuote", () => {
  it("reads reportedCurrency without a cast", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ ticker: "AAPL", currentPrice: 313.33, reportedCurrency: "USD" }),
    );
    const result = await client.stocks.getQuote("AAPL");
    expect(mockFetch.mock.calls[0][0] as string).toContain("/api/v1/stocks/AAPL/quote");
    expect(result.reportedCurrency).toBe("USD");
  });

  it("leaves reportedCurrency undefined when the issuer's currency is unknown", async () => {
    // Live behaviour on an ADR filing in a home currency: the field is omitted, along
    // with the valuation ratios that would mix two currencies. Undefined here must read
    // as "unknown", never as "USD".
    mockFetch.mockResolvedValueOnce(jsonResponse({ ticker: "TSM", currentPrice: 420.04 }));
    const result = await client.stocks.getQuote("TSM");
    expect(result.reportedCurrency).toBeUndefined();
  });
});

describe("stocks.getSentiment", () => {
  it("calls GET /api/v1/stocks/{ticker}/sentiment and returns the envelope", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        isPreview: false,
        previewReason: null,
        data: {
          ticker: "AAPL",
          sentisenseScore: 41.2,
          direction: "Bullish",
          bySource: [{ source: "news", direction: "Bullish", mentionShare: 0.52, value: 0.31 }],
        },
      }),
    );

    const result = await client.stocks.getSentiment("AAPL");
    const url = mockFetch.mock.calls[0][0] as string;

    expect(url).toContain("/api/v1/stocks/AAPL/sentiment");
    expect(result.isPreview).toBe(false);
    expect(result.data.ticker).toBe("AAPL");
    expect(result.data.bySource?.[0].value).toBe(0.31);
  });

  it("keeps a dotted share-class ticker intact", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ isPreview: false, previewReason: null, data: {} }));
    await client.stocks.getSentiment("BRK B");
    expect(mockFetch.mock.calls[0][0] as string).toContain("BRK%20B");
  });
});

describe("stocks.getOptionsSummary", () => {
  it("calls the per-ticker options summary endpoint and upper-cases the symbol", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ isPreview: false, previewReason: null, data: { asOf: "2026-08-18" } }),
    );
    const result = await client.stocks.getOptionsSummary("nvda");
    expect(mockFetch.mock.calls[0][0]).toContain("/api/v1/stocks/NVDA/options/summary");
    expect(result.data?.asOf).toBe("2026-08-18");
  });

  it("reads a null data payload as no coverage rather than an error", async () => {
    // An uncovered or unknown ticker answers 200 with a null payload, not a 404.
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ isPreview: false, previewReason: null, data: null }),
    );
    const result = await client.stocks.getOptionsSummary("ZZZZ");
    expect(result.data).toBeNull();
    expect(result.isPreview).toBe(false);
  });

  it("types the positioning reading as a number and the contract side as a string", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        isPreview: false,
        previewReason: null,
        data: {
          asOf: "2026-08-18",
          sentiment: -0.42,
          latest: { date: "2026-08-18", callVol: 900000, putVol: 700000, pcVol: 0.78 },
          context: { ivRank1y: 62.1 },
          oiWalls: { expiry: "2026-08-21", maxPain: 175, callWalls: [{ strike: 200, oi: 42100 }] },
          unusual: [{ contract: "NVDA260821C00200000", type: "call", strike: 200, premium: 27500000 }],
        },
      }),
    );
    const result = await client.stocks.getOptionsSummary("NVDA");
    expect(result.data?.sentiment).toBe(-0.42);
    expect(result.data?.latest?.pcVol).toBe(0.78);
    expect(result.data?.context?.ivRank1y).toBe(62.1);
    expect(result.data?.oiWalls?.callWalls?.[0].strike).toBe(200);
    expect(result.data?.unusual?.[0].type).toBe("call");
    // Snapshots built before the open-interest totals existed omit them.
    expect(result.data?.oiWalls?.totalCallOi).toBeUndefined();
    expect(result.data?.oiWalls?.maxPainCallOi).toBeUndefined();
  });

  it("types the open-interest totals and the max pain strike's open interest", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        isPreview: false,
        previewReason: null,
        data: {
          asOf: "2026-10-22",
          oiWalls: {
            expiry: "2026-10-23",
            maxPain: 660,
            callWalls: [{ strike: 900, oi: 15200 }],
            putWalls: [{ strike: 550, oi: 12100 }],
            totalCallOi: 412000,
            totalPutOi: 298000,
            maxPainCallOi: 0,
            maxPainPutOi: 17500,
          },
        },
      }),
    );
    const result = await client.stocks.getOptionsSummary("META");
    const walls = result.data?.oiWalls;
    expect(walls?.totalCallOi).toBe(412000);
    expect(walls?.totalPutOi).toBe(298000);
    // 0 means no calls are open at the max pain strike, not a missing reading.
    expect(walls?.maxPainCallOi).toBe(0);
    expect(walls?.maxPainPutOi).toBe(17500);
  });

  it("leaves omitted readings undefined rather than zero", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        isPreview: true,
        previewReason: "PRO_REQUIRED",
        data: { asOf: "2026-08-18", latest: { date: "2026-08-18" }, context: {} },
      }),
    );
    const result = await client.stocks.getOptionsSummary("NVDA");
    expect(result.data?.latest?.pcVol).toBeUndefined();
    expect(result.data?.context?.ivRank1y).toBeUndefined();
  });
});

describe("stocks.getOptionsHistory", () => {
  it("calls the per-ticker history endpoint and upper-cases the symbol", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        isPreview: false,
        previewReason: null,
        data: { ticker: "NVDA", window: "1y", series: [{ date: "2025-08-14", atmIv: 0.42 }] },
      }),
    );
    const result = await client.stocks.getOptionsHistory("nvda");
    expect(mockFetch.mock.calls[0][0]).toContain("/api/v1/stocks/NVDA/options/history");
    expect(result.data.series?.[0].atmIv).toBe(0.42);
  });

  it("sends the requested window as a query parameter", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        isPreview: false,
        previewReason: null,
        data: { ticker: "NVDA", window: "2y", series: [] },
      }),
    );
    await client.stocks.getOptionsHistory("NVDA", { window: "2y" });
    expect(mockFetch.mock.calls[0][0]).toContain("window=2y");
  });

  it("reports no coverage as an empty series, never as a null payload", async () => {
    // The contrast with getOptionsSummary is the whole point: that one answers null for an
    // uncovered ticker, this one answers a populated object with nothing in it. A caller
    // that null-checks here waits for a null that never arrives and reads an empty chart as
    // a live one.
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        isPreview: false,
        previewReason: null,
        data: { ticker: "ZZZZ", window: "1y", series: [] },
      }),
    );
    const result = await client.stocks.getOptionsHistory("ZZZZ");
    expect(result.data).not.toBeNull();
    expect(result.data.series).toEqual([]);
  });

  it("reports the window actually served, which need not be the one requested", async () => {
    // An unrecognised window clamps to 1y instead of erroring, and a free key is held at 1y
    // whatever it asks for, so the echoed window is the only honest label for a chart axis.
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        isPreview: false,
        previewReason: null,
        data: { ticker: "NVDA", window: "1y", series: [{ date: "2025-08-14" }] },
      }),
    );
    const result = await client.stocks.getOptionsHistory("NVDA", { window: "5y" });
    expect(result.data.window).toBe("1y");
  });
});

describe("stocks.listDetailed / listPopularDetailed", () => {
  // The API sends simpleName and companyName and has never sent `name`. Before this
  // was backfilled, every row came back with name === undefined and callers reading
  // `.name` crashed. Keep both endpoints honest.
  const wireRow = {
    ticker: "A",
    simpleName: "Agilent",
    companyName: "Agilent Technologies, Inc.",
    kbEntityId: "kb/company/107",
    urlSlug: "Agilent-Technologies-Inc",
    brandColor: null,
    socialDominance: { value: 0.00022, rank: 730, percentile: 28.87 },
  };

  it("backfills the legacy name alias from simpleName", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([wireRow]));
    const [row] = await client.stocks.listDetailed();
    expect(row.name).toBe("Agilent");
    expect(row.simpleName).toBe("Agilent");
    expect(row.companyName).toBe("Agilent Technologies, Inc.");
  });

  it("carries brandColor and socialDominance through", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([wireRow]));
    const [row] = await client.stocks.listDetailed();
    expect(row.brandColor).toBeNull();
    expect(row.socialDominance).toEqual({ value: 0.00022, rank: 730, percentile: 28.87 });
  });

  it("falls back to companyName when simpleName is absent", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([{ ticker: "A", companyName: "Agilent Technologies, Inc." }]),
    );
    const [row] = await client.stocks.listDetailed();
    expect(row.name).toBe("Agilent Technologies, Inc.");
  });

  it("does not overwrite a name the API does send", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([{ ticker: "A", name: "Explicit", simpleName: "Agilent" }]),
    );
    const [row] = await client.stocks.listDetailed();
    expect(row.name).toBe("Explicit");
  });

  it("backfills on listPopularDetailed too", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([{ ticker: "AAPL", simpleName: "Apple", companyName: "Apple Inc." }]),
    );
    const [row] = await client.stocks.listPopularDetailed();
    expect(row.name).toBe("Apple");
    expect(mockFetch.mock.calls[0][0]).toContain("/api/v1/stocks/popular/detailed");
  });
});
