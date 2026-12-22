import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ANALYST_CALLS,
  ANALYST_PROFILE,
  COVERAGE_NVDA,
  MARKET_STATUS,
  MOOD,
  PROFILE_NVDA,
  QUOTE_NVDA,
  SEARCH_TESLA,
  SENTIMENT_NVDA,
  errorResponse,
  routeFetch,
  run,
  type Route,
} from "./harness.js";
import { readConfig } from "../../src/cli/config.js";
import { targetMove } from "../../src/cli/commands/analysts.js";
import { latestSettledQuarter } from "../../src/cli/commands/flows.js";
import { VERSION } from "../../src/version.js";

afterEach(() => {
  vi.restoreAllMocks();
});

const KEYED = { SENTISENSE_API_KEY: "ssk_test" };

// The stock quote's answer to an ETF symbol, and a captured live ETF quote.
const ETF_REFUSAL = errorResponse(400, {
  error: "ticker_is_etf",
  message: "SPY is an ETF; use /api/v1/etfs/SPY/quote",
});
const QUOTE_SPY = {
  ticker: "SPY",
  currentPrice: 762.63,
  change: -1.57,
  changePercent: -0.20544360115153756,
  volume: 62110242,
  open: 766.45,
  dayHigh: 769.41,
  dayLow: 762.18,
  previousClose: 764.2,
  week52High: 779.37,
  week52Low: 629.28,
  dividendYield: 0.009942851710528042,
  aum: 818687280000,
  expenseRatio: 0.0009,
  nav: 767.44,
  inceptionDate: "1993-01-22",
  timestamp: 1790841278705,
};
const preview = <T>(data: T) => ({ isPreview: false, previewReason: null, data });

function url(result: { urls: string[] }, fragment: string): string {
  const found = result.urls.find((candidate) => candidate.includes(fragment));
  if (!found) throw new Error(`no request matched ${fragment}: ${result.urls.join(", ")}`);
  return found;
}

describe("command wiring", () => {
  it.each([".", "..", " "])("a path argument the SDK refuses (%j) is bad usage, not a network failure", async (bad) => {
    const result = await run(["sentiment", bad], { env: KEYED, fetch: routeFetch([]) });
    expect(result.code).toBe(2);
    expect(result.urls).toHaveLength(0);
    expect(result.stderr).toContain('error: stocks.getSentiment: ticker must not be empty, "." or ".."');
    expect(result.stderr).toContain("next: check the value you passed");
    expect(result.stderr).not.toContain("could not reach the API");
  });

  it("quote spends one request per ticker when nobody is reading the name", async () => {
    // A pipe and a parser do not need the display name, and a free key at 30 requests a
    // minute should not pay double for it.
    const result = await run(["quote", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
        [/\/stocks\/NVDA\/profile/, PROFILE_NVDA],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/api/v1/stocks/NVDA/quote")).toContain("app.sentisense.ai");
    expect(result.urls).toHaveLength(1);
    expect(result.urls.some((candidate) => candidate.includes("/profile"))).toBe(false);
  });

  it("quote skips the profile for --json too", async () => {
    const result = await run(["quote", "NVDA", "--json"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
        [/\/stocks\/NVDA\/profile/, PROFILE_NVDA],
      ]),
    });
    expect(result.urls).toHaveLength(1);
  });

  it("quote fetches the name for the terminal layout", async () => {
    const result = await run(["quote", "NVDA"], {
      env: KEYED,
      isTTY: true,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
        [/\/stocks\/NVDA\/profile/, PROFILE_NVDA],
      ]),
    });
    expect(result.urls).toHaveLength(2);
    expect(url(result, "/api/v1/stocks/NVDA/profile")).toBeDefined();
    expect(result.stdout).toContain("NVIDIA Corporation");
  });

  it("quote still answers when the profile lookup fails", async () => {
    const result = await run(["quote", "NVDA", "--pretty"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/NVDA\/quote/, QUOTE_NVDA]]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("NVDA");
    expect(result.stdout).not.toContain("NVIDIA Corporation");
  });

  it("quote answers an ETF symbol from the ETF quote", async () => {
    // The stock quote refuses an ETF with `ticker_is_etf`; that one error is retried.
    const result = await run(["quote", "spy", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/SPY\/quote/, ETF_REFUSAL],
        [/\/etfs\/SPY\/quote/, QUOTE_SPY],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.urls).toHaveLength(2);
    expect(url(result, "/api/v1/stocks/SPY/quote")).toBeDefined();
    expect(url(result, "/api/v1/etfs/SPY/quote")).toBeDefined();
    expect(result.stdout).toContain("762.63");
    expect(result.stdout).toContain("AUM");
    expect(result.stdout).toContain("Expense ratio");
    expect(result.stdout).toContain("0.09%");
    expect(result.stdout).not.toContain("P/E");
  });

  it("quote --json for an ETF is the exact ETF quote response", async () => {
    const result = await run(["quote", "SPY", "--json"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/SPY\/quote/, ETF_REFUSAL],
        [/\/etfs\/SPY\/quote/, QUOTE_SPY],
      ]),
    });
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(QUOTE_SPY);
  });

  it("quote mixes stocks and ETFs in one table", async () => {
    const result = await run(["quote", "NVDA", "SPY", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
        [/\/stocks\/SPY\/quote/, ETF_REFUSAL],
        [/\/etfs\/SPY\/quote/, QUOTE_SPY],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.urls).toHaveLength(3);
    expect(result.stdout).toContain("NVDA");
    expect(result.stdout).toContain("SPY");
    // A stock still costs exactly one request.
    expect(result.urls.some((candidate) => candidate.includes("/etfs/NVDA/"))).toBe(false);
  });

  // What the stock quote answers a covered fund with today: a plain 200 without the fund's own
  // fields, pointing at the ETF quote. The keys match a live SPY answer; the values are fixed.
  const SPY_STOCK_QUOTE = {
    ticker: "SPY",
    currentPrice: 762.63,
    change: -1.57,
    changePercent: -0.20544360115153756,
    volume: 62110242,
    open: 766.45,
    dayHigh: 769.41,
    dayLow: 762.18,
    previousClose: 764.2,
    week52High: 779.37,
    week52Low: 629.28,
    dividendYield: 0.009942851710528042,
    movingAverage200Day: 700.12,
    timestamp: 1790841278705,
    seeInstead: ["/api/v1/etfs/SPY/quote"],
  };

  it("quote follows a fund's seeInstead to the ETF quote", async () => {
    const result = await run(["quote", "spy", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/SPY\/quote/, SPY_STOCK_QUOTE],
        [/\/etfs\/SPY\/quote/, QUOTE_SPY],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.urls).toHaveLength(2);
    expect(url(result, "/api/v1/stocks/SPY/quote")).toBeDefined();
    expect(url(result, "/api/v1/etfs/SPY/quote")).toBeDefined();
    expect(result.stdout).toContain("AUM");
    expect(result.stdout).toContain("Expense ratio");
    expect(result.stdout).toContain("NAV");
    expect(result.stdout).not.toContain("Mkt cap");
    expect(result.stdout).not.toContain("P/E");
  });

  it("quote --json for a fund answered with seeInstead is the ETF quote response", async () => {
    const result = await run(["quote", "SPY", "--json"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/SPY\/quote/, SPY_STOCK_QUOTE],
        [/\/etfs\/SPY\/quote/, QUOTE_SPY],
      ]),
    });
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(QUOTE_SPY);
  });

  it("quote keeps the stock quote, with a note, when the fund quote fails after a 200", async () => {
    const result = await run(["quote", "SPY", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/SPY\/quote/, SPY_STOCK_QUOTE],
        [/\/etfs\/SPY\/quote/, errorResponse(500, { error: "internal_error", message: "boom" })],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("762.63");
    expect(result.stderr).toContain("note: SPY: the fund quote failed (boom)");
  });

  it("quote follows only a seeInstead that names this symbol's ETF quote", async () => {
    for (const seeInstead of [["/api/v1/etfs/QQQ/quote"], ["/api/v1/etfs/SPY/holdings"], ["https://example.com/x"]]) {
      const result = await run(["quote", "SPY", "--plain"], {
        env: KEYED,
        fetch: routeFetch([
          [/\/stocks\/SPY\/quote/, { ...SPY_STOCK_QUOTE, seeInstead }],
          [/\/etfs\//, QUOTE_SPY],
        ]),
      });
      expect(result.code).toBe(0);
      expect(result.urls).toHaveLength(1);
      expect(result.stdout).toContain("Mkt cap");
    }
  });

  it("quote with one unknown ticker prints the others and exits 4", async () => {
    const result = await run(["quote", "NVDA", "ZZZZQ", "AAPL", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
        [/\/stocks\/AAPL\/quote/, { ...QUOTE_NVDA, ticker: "AAPL", currentPrice: 271.4 }],
        [
          /\/stocks\/ZZZZQ\/quote/,
          errorResponse(404, { error: "not_found", message: "No quote data found for ticker: ZZZZQ" }),
        ],
      ]),
    });
    expect(result.code).toBe(4);
    expect(result.stdout).toContain("NVDA");
    expect(result.stdout).toContain("AAPL");
    expect(result.stdout).toContain("271.40");
    expect(result.stdout).not.toContain("ZZZZQ");
    expect(result.stderr).toContain("error: ZZZZQ: not found: No quote data found for ticker: ZZZZQ");
    expect(result.stderr).toContain("next: check the symbol.");
  });

  it("quote --json with one unknown ticker leaves it out of the keyed object", async () => {
    const result = await run(["quote", "NVDA", "ZZZZQ", "--json"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
        [/\/stocks\/ZZZZQ\/quote/, errorResponse(404, { error: "not_found", message: "nope" })],
      ]),
    });
    expect(result.code).toBe(4);
    // Still keyed by ticker, because two were asked for, even though one answered.
    expect(JSON.parse(result.stdout)).toEqual({ NVDA: QUOTE_NVDA });
    expect(result.stderr).toContain("error: ZZZZQ:");
  });

  it("quote exits with the first failure's code and prints nothing when every ticker fails", async () => {
    const result = await run(["quote", "ZZZZQ", "YYYYQ", "--plain"], {
      env: KEYED,
      fetch: routeFetch([]),
    });
    expect(result.code).toBe(4);
    expect(result.stdout).toBe("");
  });

  it("quote reports a non-404 failure in a batch with its own exit code", async () => {
    const result = await run(["quote", "NVDA", "AAPL", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
        [
          /\/stocks\/AAPL\/quote/,
          errorResponse(429, { error: "rate_limit_exceeded", message: "Rate limit exceeded" }, { "Retry-After": "30" }),
        ],
      ]),
    });
    expect(result.code).toBe(5);
    expect(result.stdout).toContain("NVDA");
    expect(result.stderr).toContain("error: AAPL: rate limited");
  });

  it("help says where --json combines two responses, and only there", async () => {
    const sentiment = await run(["help", "sentiment"]);
    expect(sentiment.stdout).toContain('{"sentiment": <sentiment response>, "series": <Score history>}');
    expect(sentiment.stdout).toContain(".sentiment.data.sentisenseScore");
    expect(sentiment.stdout).not.toContain("exact API response");

    const analysts = await run(["help", "analysts"]);
    expect(analysts.stdout).toContain('{"consensus": ..., "actions": ...}');
    expect(analysts.stdout).not.toContain("exact API response");

    const analyst = await run(["help", "analyst"]);
    expect(analyst.stdout).toContain('{"profile": ..., "calls": ...}');
    expect(analyst.stdout).not.toContain("exact API response");

    const quote = await run(["help", "quote"]);
    expect(quote.stdout).toContain("an object keyed by ticker");
    expect(quote.stdout).toContain("the others print");

    const mood = await run(["help", "mood"]);
    expect(mood.stdout).toContain("--json");
    expect(mood.stdout).toContain("Print the exact API response as JSON");
  });

  it("quote does not retry a stock refusal with any other code", async () => {
    const result = await run(["quote", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/quote/, errorResponse(400, { error: "invalid_ticker", message: "bad" })],
      ]),
    });
    expect(result.code).not.toBe(0);
    expect(result.urls).toHaveLength(1);
  });

  it("sentiment asks for the Score series over the requested window", async () => {
    const result = await run(["sentiment", "NVDA", "--days", "90", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/sentiment/, SENTIMENT_NVDA],
        [/\/metrics\/entity\/NVDA/, []],
      ]),
    });
    expect(result.code).toBe(0);
    const metrics = url(result, "/api/v2/metrics/entity/NVDA");
    expect(metrics).toContain("/metric/sentisense_score");
    expect(metrics).toContain("maxDataPoints=90");
  });

  it("mood reads the market mood index", async () => {
    const result = await run(["mood", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/market-mood/, MOOD]]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/api/v2/market-mood")).toBeDefined();
  });

  it("analysts reads consensus and recent actions", async () => {
    const result = await run(["analysts", "NVDA", "--days", "180", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /\/analyst\/NVDA\/consensus/,
          preview({
            ticker: "NVDA",
            currentPrice: 182.14,
            targetLow: 150,
            targetMean: 210,
            targetHigh: 260,
            targetMedian: 205,
            numberOfAnalysts: 58,
            upsidePercent: 15.3,
            consensusLabel: "Buy",
            recommendationMean: 1.4,
            strongBuy: 30,
            buy: 20,
            hold: 6,
            sell: 1,
            strongSell: 1,
            updatedAt: "2026-08-18",
          }),
        ],
        [
          /\/analyst\/NVDA\/actions/,
          preview([
            {
              ticker: "NVDA",
              actionDate: "2026-08-18",
              firm: "Example Research",
              actionType: "UPGRADE",
              fromGrade: "Hold",
              toGrade: "Buy",
            },
          ]),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/analyst/NVDA/actions")).toContain("lookbackDays=180");
    expect(result.stdout).toContain("Example Research");
  });

  it.each([0, null])("analysts never prints a hidden rating count as a number (%s)", async (sent) => {
    const counts = { strongBuy: sent, buy: sent, hold: 0, sell: 3, strongSell: sent };
    const result = await run(["analysts", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /\/analyst\/NVDA\/consensus/,
          {
            ...preview({ ticker: "NVDA", consensusLabel: "Buy", numberOfAnalysts: 58, ...counts }),
            isPreview: true,
            previewReason: "PRO_REQUIRED",
            withheldFields: ["data.buy", "data.strongBuy", "data.strongSell"],
          },
        ],
        [/\/analyst\/NVDA\/actions/, preview([])],
      ]),
    });
    expect(result.stdout).toMatch(/Strong buy: +n\/a/);
    expect(result.stdout).toMatch(/\bBuy: +n\/a/);
    expect(result.stdout).toMatch(/Hold: +0/);
    expect(result.stdout).toMatch(/Sell: +3/);
    expect(result.stdout + result.stderr).not.toContain("reads zero");
  });

  it("analysts prints each action's target move, a lone target, and a blank", async () => {
    const result = await run(["analysts", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/analyst\/NVDA\/consensus/, preview({ ticker: "NVDA", numberOfAnalysts: 58, targetMean: 210 })],
        [
          /\/analyst\/NVDA\/actions/,
          preview([
            { ticker: "NVDA", actionDate: "2026-11-12", firm: "Cut Research", actionType: "DOWNGRADE",
              fromGrade: "Outperform", toGrade: "Market Perform", priceTarget: 200, priorPriceTarget: 400 },
            { ticker: "NVDA", actionDate: "2026-11-12", firm: "Kept Research", actionType: "REITERATE",
              fromGrade: "Buy", toGrade: "Buy", priceTarget: 182.5, priorPriceTarget: null },
            { ticker: "NVDA", actionDate: "2026-11-11", firm: "Silent Research", actionType: "DOWNGRADE",
              fromGrade: "Buy", toGrade: "Hold", priceTarget: null, priorPriceTarget: null },
            { ticker: "NVDA", actionDate: "2026-11-10", firm: "Older Research", actionType: "UPGRADE",
              fromGrade: "Hold", toGrade: "Buy" },
          ]),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("TARGET");
    const line = (firm: string) => result.stdout.split("\n").find((l) => l.includes(firm)) ?? "";
    expect(line("Cut Research")).toContain("$400 to $200");
    expect(line("Kept Research")).toContain("$182.50");
    expect(line("Kept Research")).not.toContain(" to $");
    expect(line("Silent Research")).not.toContain("$");
    expect(line("Older Research")).not.toContain("$");
  });

  it("analysts colours a target move by its direction", () => {
    expect(targetMove({ priceTarget: 200, priorPriceTarget: 400 })).toEqual({ text: "$400 to $200", tone: "down" });
    expect(targetMove({ priceTarget: 450, priorPriceTarget: 400 })).toEqual({ text: "$400 to $450", tone: "up" });
    expect(targetMove({ priceTarget: 180, priorPriceTarget: null })).toEqual({ text: "$180" });
    expect(targetMove({ priceTarget: null, priorPriceTarget: 400 })).toEqual({ text: "" });
    expect(targetMove({})).toEqual({ text: "" });
  });

  it("earnings with no ticker reads the forward calendar", async () => {
    const result = await run(["earnings", "--week", "next", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /calendar\/earnings/,
          preview({
            earnings: [
              {
                ticker: "NVDA",
                companyName: "NVIDIA Corporation",
                earningsDate: "2026-08-26",
                earningsTime: "after_close",
                fiscalQuarter: "Q2 2027",
                confirmed: true,
                estimatedEps: 1.24,
              },
            ],
            metadata: {
              generatedAt: 1787169600,
              windowStart: "2026-08-24",
              windowEnd: "2026-08-30",
              count: 1,
              source: "sentisense",
            },
          }),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/api/v1/calendar/earnings")).toContain("week=next");
    expect(result.stdout).toContain("2026-08-26");
  });

  it("earnings --week last reads the week before this one", async () => {
    const result = await run(["earnings", "--week", "last", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /calendar\/earnings/,
          preview({
            earnings: [
              {
                ticker: "NVDA",
                companyName: "NVIDIA Corporation",
                earningsDate: "2026-08-19",
                earningsTime: "after_close",
                fiscalQuarter: "Q2 2027",
                confirmed: true,
                estimatedEps: 1.24,
              },
            ],
            metadata: {
              generatedAt: 1787169600,
              windowStart: "2026-08-17",
              windowEnd: "2026-08-23",
              count: 1,
              source: "sentisense",
            },
          }),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(url(result, "/api/v1/calendar/earnings")).toContain("week=last");
    expect(result.stdout).toContain("2026-08-19");
  });

  it("earnings rejects a week shorthand the API does not take, naming all three", async () => {
    const fetchMock = routeFetch([]);
    const result = await run(["earnings", "--week", "previous"], { env: KEYED, fetch: fetchMock });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('--week takes "this", "next" or "last", got "previous".');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("earnings help names last week in the usage and the flag", async () => {
    const result = await run(["help", "earnings"], {});
    expect(result.stdout).toContain("Usage: sentisense earnings [ticker] [--week this|next|last] [--limit N]\n");
    expect(result.stdout).toMatch(/--week <this\|next\|last>\s+Calendar window shorthand\n/);
  });

  it("earnings with a ticker reads the per-quarter analysis", async () => {
    const result = await run(["earnings", "NVDA", "--limit", "2", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /earnings-summaries/,
          preview([
            {
              fiscalPeriod: "Q1 FY2027",
              reportDate: "2026-05-27",
              headline: "Data centre revenue set another record",
              hasTranscript: true,
              generatedAt: 1780000000,
              source: "press_release",
            },
          ]),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/stocks/NVDA/earnings-summaries")).toContain("limit=2");
    expect(result.stdout).toContain("Q1 FY2027");
  });

  it("insiders reads filed transactions for the ticker", async () => {
    const result = await run(["insiders", "NVDA", "--days", "30", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /insider\/trades\/NVDA/,
          preview([
            {
              ticker: "NVDA",
              companyName: "NVIDIA Corporation",
              insiderName: "A Director",
              insiderTitle: "Director",
              insiderRelation: "DIRECTOR",
              officer: false,
              director: true,
              tenPctOwner: false,
              transactionDate: "2026-08-14",
              filedDate: "2026-08-16",
              transactionCode: "S",
              transactionType: "SELL",
              securityTitle: "Common Stock",
              sharesTransacted: 12000,
              pricePerShare: 180.2,
              totalValue: 2162400,
              sharesOwnedAfter: 40000,
              directOwnership: true,
              rule10b51: true,
            },
          ]),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/insider/trades/NVDA")).toContain("lookbackDays=30");
    expect(result.stdout).toContain("10b5-1");
  });

  it("insiders excludes code-F tax withholding from the sold total", async () => {
    const base = {
      ticker: "NVDA",
      companyName: "NVIDIA Corporation",
      insiderName: "An Officer",
      insiderTitle: "President",
      insiderRelation: "OFFICER",
      officer: true,
      director: false,
      tenPctOwner: false,
      transactionDate: "2026-08-14",
      filedDate: "2026-08-16",
      securityTitle: "Common Stock",
      sharesOwnedAfter: 40000,
      directOwnership: true,
      rule10b51: false,
    };
    const result = await run(["insiders", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /insider\/trades\/NVDA/,
          preview([
            {
              ...base,
              transactionCode: "S",
              transactionType: "SELL",
              sharesTransacted: 1000,
              pricePerShare: 100,
              totalValue: 100000,
            },
            {
              ...base,
              transactionCode: "F",
              transactionType: "SELL",
              securityTitle: "Tax Withholding",
              sharesTransacted: 9000,
              pricePerShare: 100,
              totalValue: 900000,
            },
          ]),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    // The sold headline carries only the open-market sale; the code-F dollars
    // land in a separate withheld figure and the row is labeled, not colored.
    expect(result.stdout).toMatch(/sold:\s+100k/);
    expect(result.stdout).toMatch(/withheld:\s+900k/);
    expect(result.stdout).not.toMatch(/sold:\s+1\.0?0?m/i);
    expect(result.stdout).toContain("TAX-W");
  });

  it("insights passes the urgency filter through", async () => {
    const result = await run(["insights", "NVDA", "--urgency", "high", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /insights\/stock\/NVDA/,
          preview([
            {
              insightType: "insider_buy_signal",
              insightText: "Three officers bought in the same week.",
              confidence: 0.82,
              urgency: "high",
              generatedAt: 1787000000,
            },
          ]),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/insights/stock/NVDA")).toContain("urgency=high");
    expect(result.stdout).toContain("insider_buy_signal");
  });

  it("insights names both numbers when the plain view cuts the list", async () => {
    const signals = Array.from({ length: 18 }, (_, i) => ({
      insightType: "insider_buy_signal",
      insightText: `Signal ${i + 1}.`,
      confidence: 0.8,
      urgency: "medium",
      generatedAt: 1787000000,
    }));
    const cut = await run(["insights", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/insights\/stock\/NVDA/, preview(signals)]]),
    });
    expect(cut.code).toBe(0);
    expect(cut.stdout).toContain("Showing 8 of 18 signals. Add --full for all of them and their complete text.\n");
    expect(cut.stdout).not.toContain("Add --full for the complete text of each signal.");
    expect(cut.stdout).not.toContain("Signal 9.");

    // Nothing cut: the footer stays as it was.
    const whole = await run(["insights", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/insights\/stock\/NVDA/, preview(signals.slice(0, 8))]]),
    });
    expect(whole.stdout).toContain("Add --full for the complete text of each signal.\n");
    expect(whole.stdout).not.toContain("Showing");

    // --full prints every signal and needs no footer.
    const full = await run(["insights", "NVDA", "--full", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/insights\/stock\/NVDA/, preview(signals)]]),
    });
    expect(full.stdout).toContain("Signal 18.");
    expect(full.stdout).not.toContain("Showing");
  });

  it("insights rejects an urgency the API does not accept", async () => {
    const result = await run(["insights", "NVDA", "--urgency", "urgent"], { env: KEYED });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("low, medium, or high");
  });

  it("congress reads the market-wide feed with no ticker", async () => {
    const result = await run(["congress", "--limit", "5", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/politicians\/activity/, preview([])]]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/api/v1/politicians/activity")).toContain("limit=5");
  });

  it("congress reads one ticker's filings when given a symbol", async () => {
    const result = await run(["congress", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/politicians\/filings\/NVDA/, preview([])],
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/politicians/filings/NVDA")).toBeDefined();
  });

  it("news reads the ticker story feed when given a symbol", async () => {
    const result = await run(["news", "NVDA", "--limit", "3", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /documents\/stories\/ticker\/NVDA/,
          [
            {
              cluster: {
                id: "cluster-1",
                title: "Chip demand keeps climbing",
                clusterSize: 14,
                averageSentiment: 0.31,
                clusteredAt: 1787100000,
              },
              displayTickers: ["NVIDIA Corp (NVDA)"],
              tickers: ["NVDA"],
              primaryEntityNames: ["NVIDIA Corporation"],
              impactScore: 8.4,
              brokeAt: 1787090000,
            },
          ],
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/documents/stories/ticker/NVDA")).toContain("limit=3");
    expect(result.stdout).toContain("Chip demand keeps climbing");
  });

  // The market-wide feed reads its look-back in hours, so --days has to be converted or the
  // window silently stays at the default.
  it("news turns --days into the hours the market-wide feed reads", async () => {
    const result = await run(["news", "--days", "2", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/documents\/stories\?/, []]]),
    });
    expect(result.code).toBe(0);
    const requested = url(result, "/documents/stories");
    expect(requested).toContain("filterHours=48");
    expect(requested).not.toContain("days=");
  });

  it("news without --days asks for no window at all", async () => {
    const result = await run(["news", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/documents\/stories\?/, []]]),
    });
    expect(result.code).toBe(0);
    const requested = url(result, "/documents/stories");
    expect(requested).toContain("limit=10");
    expect(requested).not.toContain("filterHours=");
    expect(requested).not.toContain("days=");
  });

  it("news on a ticker sends no window, which that feed does not take", async () => {
    const result = await run(["news", "NVDA", "--days", "2", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/documents\/stories\/ticker\/NVDA/, []],
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
      ]),
    });
    expect(result.code).toBe(0);
    const requested = url(result, "/documents/stories/ticker/NVDA");
    expect(requested).not.toContain("filterHours=");
    expect(requested).not.toContain("days=");
  });

  it("flows with no ticker reads the market-wide quarter", async () => {
    const result = await run(["flows", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/institutional\/flows/, preview({ inflows: [], outflows: [], reportDate: "2026-06-30" })],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/api/v1/institutional/flows")).toContain("limit=10");
  });

  it("flows with a ticker resolves the latest settled quarter before reading holders", async () => {
    const result = await run(["flows", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /institutional\/quarters/,
          [
            { value: "2026Q1", label: "Q1 2026", reportDate: "2026-03-31", pending: false },
            { value: "2026Q2", label: "Q2 2026", reportDate: "2026-06-30", pending: false },
          ],
        ],
        [
          /institutional\/holders\/NVDA/,
          preview({
            ticker: "NVDA",
            companyName: "NVIDIA Corporation",
            reportDate: "2026-06-30",
            totalInstitutionalShares: 1000,
            totalInstitutionalValue: 182000,
            holderCount: 1,
            holders: [
              {
                filerCik: "0000000001",
                filerName: "Example Advisors",
                filerCategory: "HEDGE_FUND",
                shares: 1000,
                valueUsd: 182000,
                changeType: "INCREASED",
                sharesChange: 100,
                sharesChangePct: 11.1,
              },
            ],
          }),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/institutional/holders/NVDA")).toContain("reportDate=2026-06-30");
    expect(result.stdout).toContain("Example Advisors");
  });

  it("options reads the end-of-day dossier", async () => {
    const result = await run(["options", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /stocks\/NVDA\/options\/summary/,
          preview({
            asOf: "2026-08-18",
            sentiment: 0.42,
            latest: { date: "2026-08-18", callVol: 900000, putVol: 700000, pcVol: 0.78, atmIv: 0.412 },
            context: { ivRank1y: 62.1 },
            oiWalls: { expiry: "2026-08-21", maxPain: 175, callWalls: [{ strike: 200, oi: 42100 }] },
            unusual: [
              {
                contract: "NVDA260821C00200000",
                type: "call",
                strike: 200,
                expiry: "2026-08-21",
                dte: 3,
                volume: 15000,
                oi: 89,
                volOiRatio: 168.5,
                premium: 27500000,
              },
            ],
          }),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/api/v1/stocks/NVDA/options/summary")).toBeDefined();
    // The positioning reading is a signed number on the wire, not a label.
    expect(result.stdout).toContain("positioning:  +0.42");
    expect(result.stdout).toContain("NVDA260821C00200000");
  });

  it("options exits 0 when a real ticker is outside the covered universe", async () => {
    // An empty result is not a failure, and it matches how an empty window behaves on every
    // other command. The ticker is verified first so a typo does not land here.
    const envelope = { isPreview: false, previewReason: null, data: null };
    const routes: Route[] = [
      [/options\/summary/, envelope],
      [/\/stocks\/KO\/quote/, { ...QUOTE_NVDA, ticker: "KO" }],
    ];
    const result = await run(["options", "KO", "--plain"], {
      env: KEYED,
      fetch: routeFetch(routes),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toBe("No options coverage for KO.\n");

    const asJson = await run(["options", "KO", "--json"], {
      env: KEYED,
      fetch: routeFetch(routes),
    });
    expect(JSON.parse(asJson.stdout)).toEqual(envelope);
    expect(asJson.code).toBe(0);
  });

  it("options shows the headline readings on a metered-out preview", async () => {
    // The preview carries its readings flat, with no latest, context or oiWalls. Reading only
    // the nested objects printed n/a for every one of them.
    const result = await run(["options", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /stocks\/NVDA\/options\/summary/,
          {
            isPreview: true,
            previewReason: "PRO_REQUIRED",
            data: {
              asOf: "2026-09-28",
              sentiment: 0.2,
              ivRank1y: 45,
              atmIv: 0.4,
              expectedMove1d: 0.0373,
              pcVol: 0.7,
              pcVolPctl1y: 60,
              maxPain: 150,
            },
          },
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("iv rank 1y:   45.0");
    expect(result.stdout).toContain("put/call vol: 0.70");
    expect(result.stdout).toContain("0.4000");
    expect(result.stdout).toContain("0.0373");
    expect(result.stdout).toContain("150");
    expect(result.stdout).toContain("only the headline readings are shown");
  });

  it("options --intraday prints the session's series", async () => {
    const fixture = JSON.parse(
      readFileSync(fileURLToPath(new URL("../fixtures/options_intraday_history.json", import.meta.url)), "utf8"),
    );
    const result = await run(["options", "NVDA", "--intraday", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/stocks\/NVDA\/options\/intraday-history/, fixture]]),
    });
    expect(result.code).toBe(0);
    const requested = url(result, "/api/v1/stocks/NVDA/options/intraday-history");
    expect(new URL(requested).searchParams.has("session")).toBe(false);
    expect(result.urls.some((candidate) => candidate.includes("/options/summary"))).toBe(false);
    expect(result.stdout).toContain("09:45 ET");
    expect(result.stdout).toContain("10:45 ET");
    expect(result.stdout).toContain("0.4415");
    // A missing cycle is one with no stored history: no board was published, or its history is
    // not stored. A fresh gap can be a write still being retried, so it is not called lost.
    expect(result.stdout).toContain(
      "Cycle 3 has no stored history (no board was published, or its history is not stored; a gap in the current session can clear on a later read)",
    );
    expect(result.stdout).not.toContain("was lost");
    expect(result.stdout).not.toContain("was published but could not be read");
  });

  it("options --session implies --intraday and sends the date", async () => {
    const result = await run(["options", "SPY", "--session", "2026-10-11", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /stocks\/SPY\/options\/intraday-history/,
          preview({ ticker: "SPY", session: "2026-10-11", live: false, delayMinutes: 15, cycles: 0, series: [] }),
        ],
        [/\/stocks\/SPY\/quote/, ETF_REFUSAL],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/options/intraday-history")).toContain("session=2026-10-11");
    expect(result.stdout).toBe("No intraday options history for SPY on 2026-10-11.\n");
  });

  it("options --intraday on a free key says it needs PRO and exits 0", async () => {
    const envelope = {
      isPreview: true,
      previewReason: "PRO_REQUIRED",
      upgrade: { plan: "PRO", url: "https://app.sentisense.ai/pricing" },
      data: null,
    };
    const result = await run(["options", "NVDA", "--intraday", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/options\/intraday-history/, envelope]]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Intraday options history for NVDA needs a PRO key.");
    expect(result.stdout).toContain("https://app.sentisense.ai/pricing");

    const asJson = await run(["options", "NVDA", "--intraday", "--json"], {
      env: KEYED,
      fetch: routeFetch([[/options\/intraday-history/, envelope]]),
    });
    expect(JSON.parse(asJson.stdout)).toEqual(envelope);
  });

  it("options rejects a malformed --session before any request", async () => {
    const fetchMock = routeFetch([]);
    const result = await run(["options", "NVDA", "--session", "10/14/2026"], { env: KEYED, fetch: fetchMock });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("--session must be a date, YYYY-MM-DD.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("screen posts the filter plan it was given", async () => {
    const result = await run(
      [
        "screen",
        "--filter",
        "SENTI_SCORE_7D:GTE:13",
        "--filter",
        "ANALYST_COUNT:GTE:5",
        "--sort",
        "SENTI_SCORE_7D:DESC",
        "--limit",
        "25",
        "--plain",
      ],
      {
        env: KEYED,
        fetch: routeFetch([[/screener\/execute/, { results: [], matched: 0, limit: 25 }]]),
      },
    );
    expect(result.code).toBe(0);
    const body = JSON.parse(String(result.inits[0].body));
    expect(body).toEqual({
      plan: {
        filters: [
          { fieldName: "SENTI_SCORE_7D", op: "GTE", value: 13 },
          { fieldName: "ANALYST_COUNT", op: "GTE", value: 5 },
        ],
        sort: { fieldName: "SENTI_SCORE_7D", dir: "DESC" },
      },
      limit: 25,
    });
  });

  it("screen turns IN into a values list", async () => {
    const result = await run(["screen", "--etf", "--filter", "ISSUER:IN:Vanguard,iShares", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/screener\/etfs\/execute/, { results: [], matched: 0, limit: 100 }]]),
    });
    expect(result.code).toBe(0);
    expect(result.urls[0]).toContain("/api/v1/screener/etfs/execute");
    const body = JSON.parse(String(result.inits[0].body));
    expect(body.plan.filters).toEqual([
      { fieldName: "ISSUER", op: "IN", values: ["Vanguard", "iShares"] },
    ]);
  });

  it("screen refuses a plan with no filters and points at the curated list", async () => {
    const result = await run(["screen"], { env: KEYED });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("--screen id");
    expect(result.stderr).toContain("--list");
  });

  it("screen rejects an unknown operator", async () => {
    const result = await run(["screen", "--filter", "SENTI_SCORE_7D:ABOVE:13"], { env: KEYED });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("unknown filter operator");
  });
});

describe("health", () => {
  it("reports a reachable host and a working key", async () => {
    const result = await run(["health", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/market-status/, MARKET_STATUS]]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("reachable: yes");
    expect(result.stdout).toContain(`cli:       sentisense-cli/${VERSION}`);
    expect(result.stdout).toContain("base url:  https://app.sentisense.ai");
  });

  it("exits 3 and says what to do when no key is configured", async () => {
    const result = await run(["health", "--plain"], {
      env: {},
      fetch: routeFetch([[/market-status/, MARKET_STATUS]]),
    });
    expect(result.code).toBe(3);
    expect(result.stdout).toContain("not configured");
    expect(result.stdout).toContain("https://app.sentisense.ai/get-api-key");
  });

  it("exits 6 when the host cannot be reached", async () => {
    const result = await run(["health", "--plain"], {
      env: KEYED,
      fetch: vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    });
    expect(result.code).toBe(6);
    expect(result.stdout).toContain("unreachable");
  });

  it("never prints any characters of the key, in plain or json output", async () => {
    const key = "ssk_live_abcdefgh1234";
    for (const flag of ["--plain", "--json"]) {
      const result = await run(["health", flag], {
        env: { SENTISENSE_API_KEY: key },
        fetch: routeFetch([[/market-status/, MARKET_STATUS]]),
      });
      expect(result.code).toBe(0);
      for (let i = 0; i + 4 <= key.length; i++) {
        expect(result.stdout).not.toContain(key.slice(i, i + 4));
        expect(result.stderr).not.toContain(key.slice(i, i + 4));
      }
    }
  });
});

describe("auth", () => {
  it("stores a key owner-readable and reports it masked", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sentisense-auth-"));
    try {
      const saved = await run(["auth", "ssk_live_abcdefgh1234", "--agent", "desk", "--plain"], {
        env: {},
        configDir: dir,
      });
      expect(saved.code).toBe(0);
      expect(saved.stdout).toContain("hidden (21 chars)");
      expect(saved.stdout).not.toContain("abcdefgh");
      expect(saved.stdout).not.toContain("1234");
      expect(readConfig(dir)).toEqual({ apiKey: "ssk_live_abcdefgh1234", agentName: "desk" });

      const shown = await run(["auth", "--plain"], { env: {}, configDir: dir });
      expect(shown.stdout).toContain("source:  config");

      const removed = await run(["auth", "--remove", "--plain"], { env: {}, configDir: dir });
      expect(removed.stdout).toContain("Removed");
      expect(readConfig(dir)).toEqual({});
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("never calls the API", async () => {
    const fetchMock = routeFetch([]);
    const result = await run(["auth", "--plain"], { env: {}, fetch: fetchMock });
    expect(result.code).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("User-Agent attribution", () => {
  it("stamps the CLI on every request, with no comment when nothing was volunteered", async () => {
    const result = await run(["quote", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/NVDA\/quote/, QUOTE_NVDA]]),
    });
    const headers = result.inits[0].headers as Record<string, string>;
    expect(headers["User-Agent"]).toBe(`sentisense-node/${VERSION} sentisense-cli/${VERSION}`);
  });

  it("adds the agent label when one is configured", async () => {
    const result = await run(["quote", "NVDA", "--agent", "research desk", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/NVDA\/quote/, QUOTE_NVDA]]),
    });
    const headers = result.inits[0].headers as Record<string, string>;
    expect(headers["User-Agent"]).toBe(
      `sentisense-node/${VERSION} sentisense-cli/${VERSION} (agent/research-desk)`,
    );
  });

  it("adds the skill slug as a bare token in the comment", async () => {
    const result = await run(["quote", "NVDA", "--skill", "stock-analysis", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/NVDA\/quote/, QUOTE_NVDA]]),
    });
    const headers = result.inits[0].headers as Record<string, string>;
    expect(headers["User-Agent"]).toBe(
      `sentisense-node/${VERSION} sentisense-cli/${VERSION} (stock-analysis)`,
    );
  });

  it("carries both identities in one comment, slug first", async () => {
    const result = await run(["mood", "--plain"], {
      env: {
        ...KEYED,
        SENTISENSE_SKILL: "stock-analysis",
        SENTISENSE_AGENT_NAME: "research-desk",
      },
      fetch: routeFetch([[/market-mood/, MOOD]]),
    });
    const headers = result.inits[0].headers as Record<string, string>;
    expect(headers["User-Agent"]).toBe(
      `sentisense-node/${VERSION} sentisense-cli/${VERSION} (stock-analysis; agent/research-desk)`,
    );
  });

  it("reads the agent label from the environment too", async () => {
    const result = await run(["mood", "--plain"], {
      env: { ...KEYED, SENTISENSE_AGENT_NAME: "nightly" },
      fetch: routeFetch([[/market-mood/, MOOD]]),
    });
    const headers = result.inits[0].headers as Record<string, string>;
    expect(headers["User-Agent"]).toContain("(agent/nightly)");
  });

  it("cannot be talked into a second comment or an extra product token", async () => {
    const result = await run(["mood", "--plain"], {
      env: {
        ...KEYED,
        SENTISENSE_SKILL: "evil) (x",
        SENTISENSE_AGENT_NAME: "a;b) real-agent/9.9 (",
      },
      fetch: routeFetch([[/market-mood/, MOOD]]),
    });
    const ua = (result.inits[0].headers as Record<string, string>)["User-Agent"];
    expect(ua).toBe(
      `sentisense-node/${VERSION} sentisense-cli/${VERSION} (evil-x; agent/ab-real-agent9.9)`,
    );
    expect(ua.match(/\(/g)).toHaveLength(1);
    expect(ua.match(/\)/g)).toHaveLength(1);
  });

  it("sends the identity through the SDK User-Agent and adds no header of its own", async () => {
    const bare = await run(["mood", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/market-mood/, MOOD]]),
    });
    const identified = await run(["mood", "--plain"], {
      env: { ...KEYED, SENTISENSE_SKILL: "stock-analysis" },
      fetch: routeFetch([[/market-mood/, MOOD]]),
    });

    const before = bare.inits[0].headers as Record<string, string>;
    const after = identified.inits[0].headers as Record<string, string>;
    // Same header set, one header changed: the identity has exactly one way in.
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
    expect(after["User-Agent"]).not.toBe(before["User-Agent"]);
    expect(
      Object.entries(after).filter(([key, value]) => before[key] !== value),
    ).toEqual([["User-Agent", after["User-Agent"]]]);
  });

  it("stores both identities and reports them back", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sentisense-identity-"));
    try {
      await run(
        ["auth", "ssk_live_abcdefgh1234", "--agent", "desk", "--skill", "stock-analysis", "--plain"],
        { env: {}, configDir: dir },
      );
      expect(readConfig(dir)).toEqual({
        apiKey: "ssk_live_abcdefgh1234",
        agentName: "desk",
        skill: "stock-analysis",
      });

      const shown = await run(["auth", "--plain"], { env: {}, configDir: dir });
      expect(shown.stdout).toContain("skill:   stock-analysis");

      const used = await run(["mood", "--plain"], {
        env: {},
        configDir: dir,
        fetch: routeFetch([[/market-mood/, MOOD]]),
      });
      const headers = used.inits[0].headers as Record<string, string>;
      expect(headers["User-Agent"]).toContain("(stock-analysis; agent/desk)");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("sends the API key header", async () => {
    const result = await run(["mood", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/market-mood/, MOOD]]),
    });
    const headers = result.inits[0].headers as Record<string, string>;
    expect(headers["X-SentiSense-API-Key"]).toBe("ssk_test");
  });

  it("honours a base URL override", async () => {
    const result = await run(["mood", "--base-url", "https://staging.example.test", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/market-mood/, MOOD]]),
    });
    expect(result.urls[0]).toBe("https://staging.example.test/api/v2/market-mood");
  });
});

describe("help and version", () => {
  it("prints the command map when run bare", async () => {
    const result = await run([], {});
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Usage: sentisense <command>");
    expect(result.stdout).toContain("Research data, not investment advice.");
  });

  it("prints per-command help with examples and exit codes", async () => {
    const result = await run(["help", "quote"], {});
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("sentisense quote NVDA AAPL MSFT");
    expect(result.stdout).toContain("Exit codes:");
    expect(result.stdout).toContain("3  missing or rejected API key");
  });

  it("prints the version", async () => {
    const result = await run(["--version"], {});
    expect(result.stdout).toBe(`${VERSION}\n`);
  });

  it("prints command help for --help without calling the API", async () => {
    const fetchMock = routeFetch([]);
    const result = await run(["quote", "--help"], { env: {}, fetch: fetchMock });
    expect(result.code).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("frames the identity fields as optional in the main help", async () => {
    const result = await run([], {});
    expect(result.stdout).toContain("Saying who is calling (optional):");
    expect(result.stdout).toContain("SENTISENSE_AGENT_NAME");
    expect(result.stdout).toContain("SENTISENSE_SKILL");
    expect(result.stdout).toContain("Nothing needs them");
  });

  it("only advertises the disclaimer once, in the main help", async () => {
    const main = await run([], {});
    const perCommand = await run(["help", "mood"], {});
    expect(main.stdout).toContain("Research data, not investment advice.");
    expect(perCommand.stdout).not.toContain("Research data, not investment advice.");
  });
});

describe("flows quarter selection", () => {
  const HOLDERS = preview({
    ticker: "NVDA",
    companyName: "NVIDIA Corporation",
    reportDate: "2026-06-30",
    totalInstitutionalShares: 1000,
    totalInstitutionalValue: 182000,
    holderCount: 1,
    holders: [
      {
        filerCik: "0000000001",
        filerName: "Example Advisors",
        filerCategory: "HEDGE_FUND",
        shares: 1000,
        valueUsd: 182000,
        changeType: "INCREASED",
        sharesChange: 100,
        sharesChangePct: 11.1,
      },
    ],
  });

  it("skips the current quarter while its filing window is still open", async () => {
    // The list leads with the current quarter, and for the 45 days after quarter end it is
    // pending: querying it returns a valid 200 with no holders, which reads exactly like a
    // stock nobody owns.
    const result = await run(["flows", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /institutional\/quarters/,
          [
            { value: "2026Q3", label: "Q3 2026", reportDate: "2026-09-30", pending: true },
            { value: "2026Q2", label: "Q2 2026", reportDate: "2026-06-30", pending: false },
            { value: "2026Q1", label: "Q1 2026", reportDate: "2026-03-31", pending: false },
          ],
        ],
        [/institutional\/holders\/NVDA/, HOLDERS],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/institutional/holders/NVDA")).toContain("reportDate=2026-06-30");
    expect(url(result, "/institutional/holders/NVDA")).not.toContain("2026-09-30");
  });

  it("falls back to the newest quarter when every one is still pending", async () => {
    const result = await run(["flows", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /institutional\/quarters/,
          [
            { value: "2026Q3", label: "Q3 2026", reportDate: "2026-09-30", pending: true },
            { value: "2026Q2", label: "Q2 2026", reportDate: "2026-06-30", pending: true },
          ],
        ],
        [/institutional\/holders\/NVDA/, HOLDERS],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/institutional/holders/NVDA")).toContain("reportDate=2026-09-30");
  });

  it("honours an explicit --quarter without asking for the list", async () => {
    const result = await run(["flows", "NVDA", "--quarter", "2026-03-31", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/institutional\/holders\/NVDA/, HOLDERS]]),
    });
    expect(result.code).toBe(0);
    expect(result.urls.some((candidate) => candidate.includes("/quarters"))).toBe(false);
    expect(url(result, "/institutional/holders/NVDA")).toContain("reportDate=2026-03-31");
  });

  it("picks the newest settled quarter whatever order the list arrives in", () => {
    expect(
      latestSettledQuarter([
        { value: "2026Q1", label: "Q1 2026", reportDate: "2026-03-31", pending: false },
        { value: "2026Q3", label: "Q3 2026", reportDate: "2026-09-30", pending: true },
        { value: "2026Q2", label: "Q2 2026", reportDate: "2026-06-30", pending: false },
      ]),
    ).toBe("2026-06-30");
  });

  it("treats a quarter with no pending flag as settled", () => {
    // Older responses predate the flag; absent must not mean pending.
    expect(
      latestSettledQuarter([{ value: "2026Q2", label: "Q2 2026", reportDate: "2026-06-30" }]),
    ).toBe("2026-06-30");
  });

  it("returns nothing for an empty list", () => {
    expect(latestSettledQuarter([])).toBeUndefined();
  });
});

describe("degraded supplementary calls", () => {
  it("still answers, exits 0, and says on stderr that the score history is missing", async () => {
    const result = await run(["sentiment", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/NVDA\/sentiment/, SENTIMENT_NVDA]]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("score 30d:");
    expect(result.stderr).toBe("note: score history unavailable, showing the reading without it\n");
  });

  it("keeps series null in --json when the history is missing", async () => {
    const result = await run(["sentiment", "NVDA", "--json"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/NVDA\/sentiment/, SENTIMENT_NVDA]]),
    });
    expect(JSON.parse(result.stdout).series).toBeNull();
    expect(result.stderr).toContain("note:");
  });

  it("says nothing when the supplementary call succeeds", async () => {
    const result = await run(["sentiment", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/sentiment/, SENTIMENT_NVDA],
        [/\/metrics\/entity\/NVDA/, [{ timestamp: 1, value: 55 }]],
      ]),
    });
    expect(result.stderr).toBe("");
  });

  it("notes a missing rating history on analysts", async () => {
    const result = await run(["analysts", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /\/analyst\/NVDA\/consensus/,
          preview({
            ticker: "NVDA",
            currentPrice: 182.14,
            targetLow: 150,
            targetMean: 210,
            targetHigh: 260,
            targetMedian: 205,
            numberOfAnalysts: 58,
            upsidePercent: 15.3,
            consensusLabel: "Buy",
            recommendationMean: 1.4,
            strongBuy: 30,
            buy: 20,
            hold: 6,
            sell: 1,
            strongSell: 1,
            updatedAt: "2026-08-18",
          }),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("target mean:");
    expect(result.stderr).toBe("note: rating history unavailable, showing the consensus without it\n");
  });
});

describe("surplus tickers", () => {
  // Silently answering a two-ticker question with one ticker's data is the worst kind of
  // wrong: confident, plausible, and about the wrong company.
  const SINGLE = [
    "sentiment",
    "analysts",
    "earnings",
    "insiders",
    "insights",
    "congress",
    "news",
    "flows",
    "options",
  ];

  for (const name of SINGLE) {
    it(`${name} rejects a second ticker instead of dropping it`, async () => {
      const fetchMock = routeFetch([]);
      const result = await run([name, "NVDA", "AAPL"], { env: KEYED, fetch: fetchMock });
      expect(result.code).toBe(2);
      expect(result.stderr).toContain(`${name} takes one ticker, and got 2`);
      expect(result.stderr).toContain("run it once per ticker");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  }

  it("quote still takes as many tickers as it is given", async () => {
    const result = await run(["quote", "NVDA", "AAPL", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
        [/\/stocks\/AAPL\/quote/, { ...QUOTE_NVDA, ticker: "AAPL" }],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("NVDA");
    expect(result.stdout).toContain("AAPL");
  });

  it("names the command that has no ticker to take", async () => {
    for (const name of ["mood", "health", "screen"]) {
      const fetchMock = routeFetch([]);
      const result = await run([name, "NVDA"], { env: KEYED, fetch: fetchMock });
      expect(result.code).toBe(2);
      expect(result.stderr).toContain(`${name} takes no ticker`);
      expect(fetchMock).not.toHaveBeenCalled();
    }
  });

  it("still reports a missing ticker separately from a surplus one", async () => {
    const result = await run(["sentiment"], { env: KEYED });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("sentiment needs a ticker");
  });
});

describe("unknown ticker verification on an empty result", () => {
  const EMPTY: Array<[string, string[], Route]> = [
    ["insiders", ["insiders", "TICKER"], [/insider\/trades\/TICKER/, preview([])]],
    ["insights", ["insights", "TICKER"], [/insights\/stock\/TICKER/, preview([])]],
    ["earnings", ["earnings", "TICKER"], [/TICKER\/earnings-summaries/, preview([])]],
    ["congress", ["congress", "TICKER"], [/politicians\/filings\/TICKER/, preview([])]],
    ["news", ["news", "TICKER"], [/documents\/stories\/ticker\/TICKER/, []]],
    [
      "options",
      ["options", "TICKER"],
      [/stocks\/TICKER\/options\/summary/, { isPreview: false, previewReason: null, data: null }],
    ],
  ];

  function withTicker(route: Route, ticker: string): Route {
    return [new RegExp(route[0].source.replace("TICKER", ticker)), route[1]];
  }

  for (const [name, argv, route] of EMPTY) {
    it(`${name} exits 4 when the empty result was a symbol that does not exist`, async () => {
      // The endpoint answers 200 with nothing, exactly as it would for a real company with a
      // quiet window, so only the follow-up lookup can tell the two apart.
      const result = await run(
        argv.map((token) => (token === "TICKER" ? "ZZZZZZ" : token)).concat("--plain"),
        {
          env: KEYED,
          fetch: routeFetch([withTicker(route, "ZZZZZZ")]),
        },
      );
      expect(result.code).toBe(4);
      expect(result.stderr).toContain('unknown ticker "ZZZZZZ"');
      expect(result.stderr).toContain("canonical tickers");
    });

    it(`${name} exits 0 when the empty result was a real but quiet symbol`, async () => {
      const result = await run(
        argv.map((token) => (token === "TICKER" ? "KO" : token)).concat("--plain"),
        {
          env: KEYED,
          fetch: routeFetch([
            withTicker(route, "KO"),
            [/\/stocks\/KO\/quote/, { ...QUOTE_NVDA, ticker: "KO" }],
          ]),
        },
      );
      expect(result.code).toBe(0);
      expect(result.stderr).toBe("");
    });
  }

  it("counts the stock quote's ETF refusal as a verified symbol", async () => {
    // `ticker_is_etf` already says the symbol exists, so no second request is spent.
    const result = await run(["options", "SPY", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/stocks\/SPY\/options\/summary/, { isPreview: false, previewReason: null, data: null }],
        [/\/stocks\/SPY\/quote/, ETF_REFUSAL],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.urls.some((candidate) => candidate.includes("/etfs/"))).toBe(false);
  });

  it("counts a fund's 200 stock quote as a verified symbol without following seeInstead", async () => {
    const result = await run(["options", "SPY", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/stocks\/SPY\/options\/summary/, { isPreview: false, previewReason: null, data: null }],
        [/\/stocks\/SPY\/quote/, { ticker: "SPY", currentPrice: 762.63, seeInstead: ["/api/v1/etfs/SPY/quote"] }],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.urls.some((candidate) => candidate.includes("/etfs/"))).toBe(false);
  });

  it("spends the verification call only on the empty path", async () => {
    const result = await run(["insiders", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /insider\/trades\/NVDA/,
          preview([
            {
              ticker: "NVDA",
              companyName: "NVIDIA Corporation",
              insiderName: "A Director",
              insiderTitle: "Director",
              insiderRelation: "DIRECTOR",
              officer: false,
              director: true,
              tenPctOwner: false,
              transactionDate: "2026-08-14",
              filedDate: "2026-08-16",
              transactionCode: "S",
              transactionType: "SELL",
              securityTitle: "Common Stock",
              sharesTransacted: 12000,
              pricePerShare: 180.2,
              totalValue: 2162400,
              sharesOwnedAfter: 40000,
              directOwnership: true,
              rule10b51: true,
            },
          ]),
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.urls).toHaveLength(1);
  });

  it("keeps the answer and notes the gap when verification itself fails", async () => {
    // A failed check is not evidence either way, so it must not turn an answered command
    // into a failure.
    const result = await run(["insiders", "KO", "--plain"], {
      env: KEYED,
      fetch: vi.fn(async (input: unknown) => {
        if (String(input).includes("/quote")) throw new TypeError("fetch failed");
        return new Response(JSON.stringify(preview([])), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    });
    expect(result.code).toBe(0);
    expect(result.stderr).toContain("could not verify KO");
  });

  it("does not verify anything on the market-wide feeds", async () => {
    const result = await run(["congress", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/politicians\/activity/, preview([])]]),
    });
    expect(result.code).toBe(0);
    expect(result.urls.some((candidate) => candidate.includes("/quote"))).toBe(false);
  });
});

describe("examples demonstrate features that actually return data", () => {
  it("every command shows an example in the top-level help", async () => {
    const result = await run(["--help"], {});
    const lines = result.stdout.split("\n");
    for (const name of ["kpis", "insiders", "search"]) {
      const at = lines.findIndex((line) => line.startsWith(`  ${name} `));
      expect(at).toBeGreaterThan(-1);
      expect(lines[at + 1]).toContain(`sentisense ${name} `);
    }
    for (let i = 0; i < lines.length; i++) {
      if (/^  [a-z]+ {2,}\S/.test(lines[i])) expect(lines[i + 1]?.trim()).not.toBe("");
    }
  });

  it("earnings shows a ticker that has stored quarters", async () => {
    // Verified live: the per-ticker analysis has no stored quarter for every tracked name,
    // so an example has to name one that does or it demos an empty feature.
    const result = await run(["help", "earnings"], {});
    expect(result.stdout).toContain("sentisense earnings AAPL");
    expect(result.stdout).not.toContain("sentisense earnings NVDA");
  });

  it("insights names a signal type that live data actually carries", async () => {
    const result = await run(["help", "insights"], {});
    expect(result.stdout).toContain("--type institutional_position_change");
    expect(result.stdout).not.toContain("insider_buy_signal");
  });

  it("insights tells the reader where real type names come from", async () => {
    const result = await run(["help", "insights"], {});
    expect(result.stdout).toContain("rather than guessing a name");
  });

  it("commands that verify an empty result say so in their help", async () => {
    for (const name of ["insiders", "insights", "earnings", "congress", "news", "flows", "options", "kpis"]) {
      const result = await run(["help", name], {});
      expect(result.stdout).toContain("An empty result verifies the ticker before reporting no data");
    }
  });
});

describe("analyst coverage, profiles, and entity search", () => {
  it("analysts --coverage asks for the coverage book and nothing else", async () => {
    const result = await run(["analysts", "NVDA", "--coverage", "--days", "180", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/analyst\/NVDA\/coverage/, COVERAGE_NVDA]]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/analyst/NVDA/coverage")).toContain("lookbackDays=180");
    expect(result.urls).toHaveLength(1);
    expect(result.urls.some((candidate) => candidate.includes("/consensus"))).toBe(false);
  });

  it("coverage prints a row per firm with the slug that addresses the person", async () => {
    const result = await run(["analysts", "NVDA", "--coverage", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/analyst\/NVDA\/coverage/, COVERAGE_NVDA]]),
    });
    expect(result.stdout).toContain("Example Research");
    expect(result.stdout).toContain("Ada Example");
    expect(result.stdout).toContain("ada-example");
    expect(result.stdout).toContain("$240.00");
    // A desk covering on a rating action alone is a real reading, not a dropped row.
    expect(result.stdout).toContain("Rating Only Partners");
    expect(result.stdout).toContain("DOWNGRADE");
  });

  it("coverage prints the rating buckets that survive the free truncation", async () => {
    const result = await run(["analysts", "NVDA", "--coverage", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/analyst\/NVDA\/coverage/, COVERAGE_NVDA]]),
    });
    expect(result.stdout).toMatch(/Buy: +2/);
    expect(result.stdout).toMatch(/Hold: +1/);
    expect(result.stdout).toMatch(/Sell: +0/);
    expect(result.stdout).toMatch(/Unrated: +0/);
    expect(result.stdout).toMatch(/Total: +3/);
  });

  it("coverage says how many firms it is showing of the whole book", async () => {
    const result = await run(["analysts", "NVDA", "--coverage", "--limit", "1", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/analyst\/NVDA\/coverage/, COVERAGE_NVDA]]),
    });
    expect(result.stdout).toContain("Showing 1 of 3 firms");
    // --limit trims the print, never the request: the whole book still came back.
    expect(url(result, "/analyst/NVDA/coverage")).not.toContain("limit=");
  });

  it("coverage --json is the envelope exactly as received", async () => {
    const result = await run(["analysts", "NVDA", "--coverage", "--json"], {
      env: KEYED,
      fetch: routeFetch([[/\/analyst\/NVDA\/coverage/, COVERAGE_NVDA]]),
    });
    expect(JSON.parse(result.stdout)).toEqual(COVERAGE_NVDA);
  });

  it("analyst reads one profile and skips the calls request without --calls", async () => {
    const result = await run(["analyst", "ada-example", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/analyst\/people\/ada-example$/, ANALYST_PROFILE]]),
    });
    expect(result.code).toBe(0);
    expect(result.urls).toHaveLength(1);
    expect(result.stdout).toContain("Ada Example");
    expect(result.stdout).toContain("Example Research");
    expect(result.stdout).toContain("NVDA");
  });

  it("analyst --calls appends the call history and honours --limit", async () => {
    const result = await run(["analyst", "ada-example", "--calls", "--limit", "50", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/analyst\/people\/ada-example\/calls/, ANALYST_CALLS],
        [/\/analyst\/people\/ada-example/, ANALYST_PROFILE],
      ]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/analyst/people/ada-example/calls")).toContain("limit=50");
    expect(result.stdout).toContain("2026-08-18");
    expect(result.stdout).toContain("Example Wire");
  });

  it("analyst always says the output is not accuracy scoring", async () => {
    const result = await run(["analyst", "ada-example", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/analyst\/people\/ada-example/, ANALYST_PROFILE]]),
    });
    expect(result.stdout).toContain("not accuracy scoring");
  });

  it("analyst rejects a name before spending a request, and says where slugs come from", async () => {
    const result = await run(["analyst", "Ada Example", "--plain"], {
      env: KEYED,
      fetch: routeFetch([]),
    });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("takes a slug, not a name");
    expect(result.stderr).toContain("--coverage");
    expect(result.urls).toHaveLength(0);
  });

  it("analyst exits 4 when the slug matches nobody", async () => {
    const result = await run(["analyst", "nobody-here", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/analyst\/people\//, errorResponse(404, { message: "no analyst for that slug" })],
      ]),
    });
    expect(result.code).toBe(4);
  });

  it("search resolves a name to a symbol", async () => {
    const result = await run(["search", "Tesla", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/ontology\/entities\/search/, SEARCH_TESLA]]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/ontology/entities/search")).toContain("q=Tesla");
    expect(result.stdout).toContain("TSLA");
    expect(result.stdout).toContain("Tesla, Inc.");
    expect(result.stdout).toContain("company");
    expect(result.stdout).toContain("elon-musk");
  });

  it("search takes an unquoted multi-word name and the type filter", async () => {
    const result = await run(["search", "Elon", "Musk", "--type", "person", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/ontology\/entities\/search/, [SEARCH_TESLA[1]]]]),
    });
    expect(result.code).toBe(0);
    const requested = url(result, "/ontology/entities/search");
    expect(requested).toContain("q=Elon+Musk");
    expect(requested).toContain("type=person");
  });

  it("search exits 4 when nothing matches", async () => {
    const result = await run(["search", "zzzzqqq", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/ontology\/entities\/search/, []]]),
    });
    expect(result.code).toBe(4);
    expect(result.stderr).toContain('nothing matches "zzzzqqq"');
  });

  it("search rejects a query the API would reject, before sending it", async () => {
    const result = await run(["search", "T", "--plain"], { env: KEYED, fetch: routeFetch([]) });
    expect(result.code).toBe(2);
    expect(result.urls).toHaveLength(0);
  });

  it("search rejects an unknown --type and lists the ones that work", async () => {
    const result = await run(["search", "Tesla", "--type", "widget", "--plain"], {
      env: KEYED,
      fetch: routeFetch([]),
    });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("person");
    expect(result.urls).toHaveLength(0);
  });

  it("search --json is the array exactly as received", async () => {
    const result = await run(["search", "Tesla", "--json"], {
      env: KEYED,
      fetch: routeFetch([[/\/ontology\/entities\/search/, SEARCH_TESLA]]),
    });
    expect(JSON.parse(result.stdout)).toEqual(SEARCH_TESLA);
  });

  it("both new commands are in the map and reachable from help", async () => {
    const main = await run([], {});
    expect(main.stdout).toContain("analyst ");
    expect(main.stdout).toContain("search ");
    const help = await run(["help", "analyst"], {});
    expect(help.stdout).toContain("Takes a slug, not a name");
  });
});

describe("sample companies", () => {
  const trade = {
    transactionDate: "2026-09-08",
    insiderName: "Example Officer",
    officerTitle: "Officer",
    transactionType: "SELL",
    shares: 1000,
    totalValue: 100000,
  };

  it("says why a free key got the full answer", async () => {
    const result = await run(["insiders", "TSLA"], {
      env: KEYED,
      fetch: routeFetch([
        [/insider\/trades\/TSLA/, { isPreview: false, previewReason: null, sampleCompany: true, data: [trade] }],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("TSLA is a sample company: full data on every plan.");
    expect(result.stdout).not.toContain("Preview response");
  });

  it("names the sample companies from the response on a preview", async () => {
    const result = await run(["insiders", "AAPL"], {
      env: KEYED,
      fetch: routeFetch([
        [
          /insider\/trades\/AAPL/,
          {
            isPreview: true,
            previewReason: "PRO_REQUIRED",
            totalCount: 71,
            upgrade: { plan: "PRO", sampleTickers: ["TSLA", "MSFT"] },
            data: [trade],
          },
        ],
      ]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Preview response: 71 transactions exist");
    expect(result.stdout).toContain("Full data on every plan for the sample companies: TSLA, MSFT.");
  });

  it("stays quiet on a PRO answer and on a preview with no list", async () => {
    const pro = await run(["insiders", "TSLA"], {
      env: KEYED,
      fetch: routeFetch([[/insider\/trades\/TSLA/, { isPreview: false, previewReason: null, data: [trade] }]]),
    });
    expect(pro.stdout).not.toContain("sample compan");
    const bare = await run(["insiders", "AAPL"], {
      env: KEYED,
      fetch: routeFetch([
        [/insider\/trades\/AAPL/, { isPreview: true, previewReason: "PRO_REQUIRED", upgrade: { plan: "PRO" }, data: [trade] }],
      ]),
    });
    expect(bare.stdout).not.toContain("sample compan");
  });

  it("keeps the JSON output untouched", async () => {
    const envelope = { isPreview: false, previewReason: null, sampleCompany: true, data: [trade] };
    const result = await run(["insiders", "TSLA", "--json"], {
      env: KEYED,
      fetch: routeFetch([[/insider\/trades\/TSLA/, envelope]]),
    });
    expect(JSON.parse(result.stdout)).toEqual(envelope);
  });

  it("carries the note on a ticker's filings and not on the market-wide feed", async () => {
    const filing = {
      ticker: "TSLA",
      politicianName: "Example Member",
      party: "D",
      state: "CA",
      transactionDate: "2026-09-08",
      transactionType: "PURCHASE",
      amountRange: "$1,001 - $15,000",
    };
    const byTicker = await run(["congress", "TSLA"], {
      env: KEYED,
      fetch: routeFetch([
        [/politicians\/filings\/TSLA/, { isPreview: false, previewReason: null, sampleCompany: true, data: [filing] }],
      ]),
    });
    expect(byTicker.stdout).toContain("TSLA is a sample company");
    const feed = await run(["congress"], {
      env: KEYED,
      fetch: routeFetch([
        [/politicians\/activity/, { isPreview: true, previewReason: "PRO_REQUIRED", upgrade: { plan: "PRO" }, data: [filing] }],
      ]),
    });
    expect(feed.stdout).not.toContain("sample compan");
  });
});

describe("kpis", () => {
  // Illustrative values, not a live payload.
  const deliveries = {
    id: "vehicle_deliveries",
    name: "Vehicle Deliveries",
    category: "operating_metric",
    unit: "vehicles",
    displayFormat: "number",
    chartType: "bar",
    sourceRef: "Example 10-Q",
    values: [
      { period: "Q2 2026", date: "2026-06-30", value: 400000 },
      { period: "Q3 2025", date: "2025-09-30", value: 400000 },
      { period: "Q3 2026", date: "2026-09-30", value: 500000, isEstimate: true },
    ],
  };
  const margin = {
    id: "gross_margin",
    name: "Gross Margin",
    category: "margin",
    unit: "percent",
    displayFormat: "percent",
    chartType: "line",
    values: [
      { period: "Q3 2025", date: "2025-09-30", value: 18.5 },
      { period: "Q3 2026", date: "2026-09-30", value: 20 },
    ],
  };
  const revenue = {
    id: "automotive_revenue",
    name: "Automotive Revenue",
    category: "segment_revenue",
    unit: "USD",
    displayFormat: "currency_abbreviated",
    chartType: "bar",
    values: [{ period: "Q3 2026", date: "2026-09-30", value: 20000000000 }],
  };
  const retired = {
    id: "regulatory_credits",
    name: "Regulatory Credits",
    category: "other_revenue",
    unit: "USD",
    displayFormat: "currency_abbreviated",
    chartType: "bar",
    discontinued: true,
    discontinuedNote: "No longer broken out.",
    values: [{ period: "Q4 2024", date: "2024-12-31", value: 600000000 }],
  };
  const company = { ticker: "TSLA", companyName: "Tesla, Inc.", lastUpdated: "2026-10-23T12:00:00Z" };
  const FULL = {
    isPreview: false,
    previewReason: null,
    sampleCompany: true,
    data: { ...company, kpis: [deliveries, margin, revenue, retired] },
  };
  const PRO = { isPreview: false, previewReason: null, data: { ...company, kpis: [deliveries] } };
  const LOCKED = {
    isPreview: true,
    previewReason: "PRO_REQUIRED",
    upgrade: { plan: "PRO", sampleTickers: ["TSLA", "MSFT"] },
    data: { ticker: "AAPL", companyName: "Apple Inc.", lastUpdated: "2026-10-31T12:00:00Z", kpis: [] },
  };

  it("prints one row per series with its latest value and year-over-year change", async () => {
    const result = await run(["kpis", "tsla", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/TSLA\/kpis$/, FULL]]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/api/v1/stocks/TSLA/kpis")).toBeDefined();
    expect(result.stdout).toContain("vehicle_deliveries");
    expect(result.stdout).toContain("automotive_revenue");
    expect(result.stdout).toContain("Q3 2026 (prelim)");
    expect(result.stdout).toContain("500k vehicles");
    expect(result.stdout).toContain("+25.0%");
    expect(result.stdout).toContain("+1.5 pts");
    expect(result.stdout).toContain("$20B");
    expect(result.stdout).not.toContain("regulatory_credits");
    expect(result.stdout).toContain("1 discontinued series hidden. Add --full to show them.");
    expect(result.stdout).toContain("TSLA is a sample company: full data on every plan.");
  });

  it("shows discontinued series, marked, under --full", async () => {
    const result = await run(["kpis", "TSLA", "--plain", "--full"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/TSLA\/kpis$/, FULL]]),
    });
    expect(result.stdout).toContain("Regulatory Credits (discontinued)");
    expect(result.stdout).not.toContain("discontinued series hidden");
  });

  it("explains a locked company on a free key and exits 0", async () => {
    const result = await run(["kpis", "AAPL", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/AAPL\/kpis$/, LOCKED]]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Apple Inc.");
    expect(result.stdout).not.toContain("series:  0");
    expect(result.stdout).toContain("Preview response: KPI values for this company are PRO.");
    expect(result.stdout).toContain('sentisense kpis AAPL --types');
    expect(result.stdout).toContain("Full data on every plan for the sample companies: TSLA, MSFT.");
    // An empty preview is an answer, so no verification lookup is spent on it.
    expect(result.urls).toHaveLength(1);
  });

  it("stays quiet about sample companies on a PRO answer", async () => {
    const result = await run(["kpis", "TSLA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/TSLA\/kpis$/, PRO]]),
    });
    expect(result.code).toBe(0);
    expect(result.stdout).not.toContain("sample compan");
    expect(result.stdout).not.toContain("Preview response");
  });

  it("prints one series' periods newest first with --series", async () => {
    const result = await run(["kpis", "TSLA", "--series", "vehicle_deliveries", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/TSLA\/kpis$/, FULL]]),
    });
    expect(result.code).toBe(0);
    const newest = result.stdout.indexOf("Q3 2026");
    const middle = result.stdout.indexOf("Q2 2026");
    const oldest = result.stdout.indexOf("Q3 2025");
    expect(newest).toBeGreaterThan(-1);
    expect(newest).toBeLessThan(middle);
    expect(middle).toBeLessThan(oldest);
    expect(result.stdout).toContain("Source: Example 10-Q");
  });

  it("exits 4 on a series id the company does not report", async () => {
    const result = await run(["kpis", "TSLA", "--series", "nope", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/TSLA\/kpis$/, FULL]]),
    });
    expect(result.code).toBe(4);
    expect(result.stderr).toContain('no KPI series "nope"');
  });

  it("lists the series without values with --types", async () => {
    const types = [
      { id: "vehicle_deliveries", name: "Vehicle Deliveries", category: "operating_metric", chartType: "bar" },
    ];
    const result = await run(["kpis", "TSLA", "--types", "--plain"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/TSLA\/kpis\/types/, types]]),
    });
    expect(result.code).toBe(0);
    expect(url(result, "/api/v1/stocks/TSLA/kpis/types")).toBeDefined();
    expect(result.urls).toHaveLength(1);
    expect(result.stdout).toContain("Vehicle Deliveries");
    expect(result.stdout).toContain("operating_metric");
  });

  it("lists coverage with the sample companies marked", async () => {
    const coverage = {
      count: 3,
      tickers: [
        { ticker: "AAA", companyName: "Example A Corp", lastUpdated: "2026-10-01", kpiCount: 4 },
        { ticker: "MSFT", companyName: "Microsoft Corporation", lastUpdated: "2026-10-30", kpiCount: 9, sampleCompany: true },
        { ticker: "TSLA", companyName: "Tesla, Inc.", lastUpdated: "2026-10-23", kpiCount: 8, sampleCompany: true },
      ],
    };
    const fetch = () => routeFetch([[/\/stocks\/with-kpis/, coverage]]);
    const brief = await run(["kpis", "--coverage", "--plain"], { env: KEYED, fetch: fetch() });
    expect(brief.code).toBe(0);
    expect(brief.stdout).toContain("3 tickers");
    expect(brief.stdout).toContain("TSLA");
    expect(brief.stdout).not.toContain("AAA");
    expect(brief.stdout).toContain("Showing the 2 sample companies of 3 covered tickers. Add --full");
    const all = await run(["kpis", "--coverage", "--full", "--plain"], { env: KEYED, fetch: fetch() });
    expect(all.stdout).toContain("AAA");
    expect(all.stdout).toContain("sample");
  });

  it("rejects a ticker alongside --coverage", async () => {
    const result = await run(["kpis", "TSLA", "--coverage"], { env: KEYED });
    expect(result.code).toBe(2);
    expect(result.urls).toHaveLength(0);
  });

  it("passes the envelope through untouched with --json", async () => {
    const result = await run(["kpis", "AAPL", "--json"], {
      env: KEYED,
      fetch: routeFetch([[/\/stocks\/AAPL\/kpis$/, LOCKED]]),
    });
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(LOCKED);
  });

  it("exits 4 for a real company without coverage, and for a typo", async () => {
    const uncovered = await run(["kpis", "NVDA", "--plain"], {
      env: KEYED,
      fetch: routeFetch([
        [/\/stocks\/NVDA\/kpis$/, errorResponse(404, { error: "not_found", message: "no KPIs" })],
        [/\/stocks\/NVDA\/quote/, QUOTE_NVDA],
      ]),
    });
    expect(uncovered.code).toBe(4);
    expect(uncovered.stderr).toContain("NVDA has no curated KPI coverage yet.");
    const typo = await run(["kpis", "ZZZZQ", "--plain"], { env: KEYED });
    expect(typo.code).toBe(4);
    expect(typo.stderr).toContain('unknown ticker "ZZZZQ"');
  });
});
