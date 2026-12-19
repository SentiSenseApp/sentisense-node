import type { APIClient } from "../client.js";
import { pathSegment } from "../pathSegment.js";
import type {
  WhatChanged,
  WhatChangedOptions,
  AISummary,
  ChartData,
  ChartDataPoint,
  CompanyKpisData,
  EtfMembership,
  FloatInfo,
  Fundamentals,
  FundamentalsHistory,
  FundamentalsPe,
  FundamentalsPeriodsResponse,
  TtmFundamentals,
  GetAISummaryOptions,
  GetChartOptions,
  GetDescriptionsOptions,
  GetFundamentalsOptions,
  GetFundamentalsHistoryOptions,
  GetFundamentalsPeOptions,
  GetImagesOptions,
  GetMetricsBreakdownOptions,
  GetProfileOptions,
  GetOptionsHistoryOptions,
  GetOptionsIntradayHistoryOptions,
  GetSimilarOptions,
  GetStockEtfsOptions,
  GetShortInterestOptions,
  GetShortVolumeOptions,
  GetStockGraphOptions,
  HistoricalRevenue,
  KpiCoverageResponse,
  KpiTypeEntry,
  MarketStatus,
  MetricsBreakdown,
  OptionsHistory,
  OptionsIntradayHistory,
  OptionsSummary,
  PreviewResponse,
  SimilarStock,
  ShortInterest,
  ShortVolume,
  StockDetail,
  StockEntity,
  StockGraph,
  StockSentiment,
  StockImage,
  StockPrice,
  StockProfile,
  StockQuote,
  StockRatingResponse,
} from "../types.js";

/**
 * Fill the legacy `name` alias from the fields the API actually sends.
 *
 * `/stocks/detailed` and `/stocks/popular/detailed` return `simpleName` and
 * `companyName`; they have never sent `name`. Callers reading `.name` got
 * `undefined`, so it is backfilled here rather than left to crash.
 */
function withLegacyName(rows: StockDetail[]): StockDetail[] {
  if (!Array.isArray(rows)) return rows;
  return rows.map((row) =>
    row && !row.name ? { ...row, name: row.simpleName || row.companyName || "" } : row,
  );
}

export class Stocks {
  constructor(private client: APIClient) {}

  /** List all available ticker symbols. */
  async list(): Promise<string[]> {
    return this.client.get("/api/v1/stocks");
  }

  /** List all stocks with company names, kbEntityId, urlSlug. */
  async listDetailed(): Promise<StockDetail[]> {
    const rows = await this.client.get<StockDetail[]>("/api/v1/stocks/detailed");
    return withLegacyName(rows);
  }

  /** Get popular ticker symbols. */
  async listPopular(): Promise<string[]> {
    return this.client.get("/api/v1/stocks/popular");
  }

  /** Get popular stocks with details. */
  async listPopularDetailed(): Promise<StockDetail[]> {
    const rows = await this.client.get<StockDetail[]>("/api/v1/stocks/popular/detailed");
    return withLegacyName(rows);
  }

  /** Get real-time price for a single ticker. */
  async getPrice(ticker: string): Promise<StockPrice> {
    return this.client.get("/api/v1/stocks/price", { ticker });
  }

  /**
   * Get aggregate quote snapshot: live price, today OHLC, 52-week range,
   * market cap, P/E, EPS TTM, and dividend yield in a single call.
   * All fields except `ticker` may be null when upstream data is unavailable.
   *
   * A fund ticker gets a normal quote without AUM or NAV, plus `seeInstead` pointing at the
   * fund quote when that covers it: call `etfs.quote()` for those fields.
   */
  async getQuote(ticker: string): Promise<StockQuote> {
    return this.client.get(`/api/v1/stocks/${pathSegment("stocks.getQuote", "ticker", ticker)}/quote`);
  }

  /** Get real-time prices for multiple tickers. */
  async getPrices(tickers: string[]): Promise<StockPrice[]> {
    return this.client.get("/api/v1/stocks/prices", {
      tickers: tickers.join(","),
    });
  }

  /** Get batch company logo URLs. */
  async getImages(
    tickers: string[],
    options?: GetImagesOptions,
  ): Promise<Record<string, StockImage>> {
    return this.client.get("/api/v1/stocks/images", {
      tickers: tickers.join(","),
      ...options,
    });
  }

  /** Get company profiles with branding, market cap, sector. */
  async getDescriptions(
    tickers: string[],
    options?: GetDescriptionsOptions,
  ): Promise<Record<string, StockProfile>> {
    return this.client.get("/api/v1/stocks/descriptions", {
      tickers: tickers.join(","),
      ...options,
    });
  }

  /** Get peer/similar stocks. */
  async getSimilar(ticker: string, options?: GetSimilarOptions): Promise<SimilarStock[]> {
    return this.client.get(`/api/v1/stocks/${pathSegment("stocks.getSimilar", "ticker", ticker)}/similar`, options);
  }

  /**
   * List the ETFs that hold a stock, heaviest weight first.
   *
   * Resolves to a bare array (no preview envelope) on every tier, sorted by `weightPct`
   * descending, then `etfTicker` ascending. A ticker no tracked fund holds, or an unknown
   * ticker, resolves to `[]` rather than throwing. Only funds SentiSense tracks with a
   * holdings file are searched, and some funds' holdings are partial, so the list is not
   * every fund in the market. `ticker` is case-insensitive. Counts against the monthly
   * quota like other data endpoints.
   */
  async getEtfs(ticker: string, options?: GetStockEtfsOptions): Promise<EtfMembership[]> {
    return this.client.get(`/api/v1/stocks/${pathSegment("stocks.getEtfs", "ticker", ticker)}/etfs`, options);
  }

  /** Get company profile (CEO, sector, industry, market data). */
  async getProfile(ticker: string, options?: GetProfileOptions): Promise<StockProfile> {
    return this.client.get(`/api/v1/stocks/${pathSegment("stocks.getProfile", "ticker", ticker)}/profile`, options);
  }

  /**
   * Get the headline sentiment picture for a stock in one call.
   *
   * Returns the SentiSense Score with its 30-day regime, mention volume and social
   * dominance, per-source tone in `bySource`, plus related tickers, story drivers, a
   * narrative and an FAQ. Available in full on every API-key tier.
   *
   * Use `entityMetrics.getMetrics(ticker, "sentiment", ...)` instead when you need a time
   * series over a specific window rather than the headline read. Returns 404 for tickers
   * with no sentiment coverage.
   */
  async getSentiment(ticker: string): Promise<PreviewResponse<StockSentiment>> {
    return this.client.get(
      `/api/v1/stocks/${pathSegment("stocks.getSentiment", "ticker", ticker)}/sentiment`,
    );
  }

  /**
   * Compare the Risk Factors text of a company's SEC filings, each with the one before it.
   *
   * Every row sets one 10-K or 10-Q against the previous filing of the same form, newest
   * first: how much the section changed, and excerpts of the passages added, removed or
   * rewritten. Pass `form` to keep one form and `limit` for 1 to 12 filings (default 4).
   *
   * `diff` is absent on a free preview and on the earliest filing held for a form. A ticker
   * outside coverage resolves to an empty `data` array, not an error.
   */
  async getWhatChanged(ticker: string, options?: WhatChangedOptions): Promise<WhatChanged> {
    return this.client.get(
      `/api/v1/stocks/${pathSegment("stocks.getWhatChanged", "ticker", ticker)}/what-changed`,
      options,
    );
  }

  /** Get related ontology entities (people, products, partners). */
  async getEntities(ticker: string): Promise<StockEntity[]> {
    return this.client.get(`/api/v1/stocks/${pathSegment("stocks.getEntities", "ticker", ticker)}/entities`);
  }

  /**
   * Get the company knowledge graph around a stock: the people, products, peers and other
   * entities linked to the company, and the typed relationships between them.
   *
   * Every identifier in the response is a slug, the same handle the metric and document
   * endpoints take, so a node can be passed straight to them. `depth` is 1 (default) or 2,
   * `cap` limits the number of non-root nodes (1 to 200, default 75); the root is always
   * included in addition. Out-of-range values are rejected with a 400. A ticker with no
   * graph returns a `NotFoundError`.
   */
  async getGraph(ticker: string, options?: GetStockGraphOptions): Promise<StockGraph> {
    return this.client.get(
      `/api/v1/stocks/${pathSegment("stocks.getGraph", "ticker", ticker.toUpperCase())}/graph`,
      options,
    );
  }

  /**
   * Get AI-generated stock analysis report. Requires PRO tier.
   *
   * `depth: "deep"` returns the full curated report and consumes one report view on
   * metered tiers; the default `"basic"` returns the one-paragraph summary.
   *
   * The deprecated `forceRefresh` option is accepted and discarded, not forwarded.
   */
  async getAISummary(ticker: string, options?: GetAISummaryOptions): Promise<AISummary> {
    const { forceRefresh: _forceRefresh, ...params } = options ?? {};
    return this.client.get(`/api/v1/stocks/${pathSegment("stocks.getAISummary", "ticker", ticker)}/ai-summary`, params);
  }

  /** Get sentiment/mention metrics breakdown by entity. */
  async getMetricsBreakdown(
    ticker: string,
    metricType: string,
    options?: GetMetricsBreakdownOptions,
  ): Promise<MetricsBreakdown> {
    return this.client.get(
      `/api/v1/stocks/${pathSegment("stocks.getMetricsBreakdown", "ticker", ticker)}/metrics/${pathSegment("stocks.getMetricsBreakdown", "metricType", metricType)}/breakdown`,
      options,
    );
  }

  /**
   * Get historical OHLCV chart data.
   *
   * The API returns a bare array of points; this normalizes it to
   * `{ ticker, timeframe, data }`. `timeframe` echoes the requested value
   * (defaulting to "1M", matching the server default when omitted).
   */
  async getChart(ticker: string, options?: GetChartOptions): Promise<ChartData> {
    const data = await this.client.get<ChartDataPoint[]>("/api/v1/stocks/chart", {
      ticker,
      ...options,
    });
    return { ticker, timeframe: options?.timeframe ?? "1M", data };
  }

  /** Get current market open/closed/pre-market/after-hours status. */
  async getMarketStatus(): Promise<MarketStatus> {
    return this.client.get("/api/v1/stocks/market-status");
  }

  /**
   * Get financial statement data for one reporting period: income statement, balance sheet,
   * and cash flow, including `capitalExpenditure` and `freeCashFlow`.
   *
   * Capital expenditure is signed as filed, so normally negative. See {@link Fundamentals}
   * for the free-cash-flow relationship and when it is `null`.
   */
  async getFundamentals(ticker: string, options?: GetFundamentalsOptions): Promise<Fundamentals> {
    return this.client.get("/api/v1/stocks/fundamentals", { ticker, ...options });
  }

  /**
   * Get up to 40 quarters or 20 years of full financial statements, newest first: the same
   * period object as `getFundamentals()`, with the trailing-twelve-month, price-ratio and market
   * fields null on every row. A ticker with no statements resolves with an empty `periods` and a
   * `reason` rather than throwing.
   *
   * Periods served from an SEC-backed record carry the optional provenance fields `source`,
   * `sourceRef`, `secFiled` and `lineSources`; see {@link Fundamentals}.
   */
  async getFundamentalsHistory(
    ticker: string,
    options?: GetFundamentalsHistoryOptions,
  ): Promise<FundamentalsHistory> {
    return this.client.get("/api/v1/stocks/fundamentals/history", { ticker, ...options });
  }

  /**
   * Get the trailing and forward P/E at the latest price, and the trailing P/E over time.
   * Trailing P/E is the price over diluted GAAP EPS for the last twelve months, each history
   * point using only the filings public before that session; forward P/E is the price over the
   * analysts' mean EPS estimate for the next twelve months. `peRatio` is `null` with
   * `notMeaningful: true` when EPS is at or below zero or the ratio would be above 1,000.
   * `forward.fy1` and `forward.fy2` are PRO and absent on a free key outside the sample
   * companies. Sending `range` with `from` or `to` is refused by the types and by the API (400).
   */
  async getFundamentalsPe(
    ticker: string,
    options?: GetFundamentalsPeOptions,
  ): Promise<FundamentalsPe> {
    return this.client.get("/api/v1/stocks/fundamentals/pe", { ticker, ...options });
  }

  /** Get available fiscal periods. The periods are in `periods`. */
  async getFundamentalsPeriods(ticker: string): Promise<FundamentalsPeriodsResponse> {
    return this.client.get("/api/v1/stocks/fundamentals/periods", { ticker });
  }

  /**
   * Get the trailing-twelve-month fundamentals snapshot: TTM ratios, a different
   * shape from the per-period statement data `getFundamentals()` returns.
   */
  async getCurrentFundamentals(ticker: string): Promise<TtmFundamentals> {
    return this.client.get("/api/v1/stocks/fundamentals/current", { ticker });
  }

  /**
   * Get recent revenue, gross profit, operating income, net income and EPS per fiscal period.
   * A ticker with no data resolves with an empty `dataPoints` and a `reason`.
   */
  async getHistoricalRevenue(ticker: string): Promise<HistoricalRevenue> {
    return this.client.get("/api/v1/stocks/fundamentals/historical/revenue", { ticker });
  }

  /**
   * Get short interest history (FINRA), newest first: shares short, days to cover and
   * average daily volume per settlement date. `limit` defaults to 24 settlement dates.
   */
  async getShortInterest(
    ticker: string,
    options?: GetShortInterestOptions,
  ): Promise<ShortInterest> {
    return this.client.get("/api/v1/stocks/short-interest", { ticker, ...options });
  }

  /** Get float information. */
  async getFloat(ticker: string): Promise<FloatInfo> {
    return this.client.get("/api/v1/stocks/float", { ticker });
  }

  /**
   * Get daily short volume, newest first: shares sold short against total volume on the
   * reporting venues. `limit` defaults to 90 trading days.
   */
  async getShortVolume(
    ticker: string,
    options?: GetShortVolumeOptions,
  ): Promise<ShortVolume> {
    return this.client.get("/api/v1/stocks/short-volume", { ticker, ...options });
  }

  /**
   * Get company-specific KPI time-series for a ticker. Returns curated GAAP and
   * non-GAAP metrics from earnings filings (e.g. iPhone unit sales, Tesla deliveries,
   * AWS revenue).
   *
   * Free users receive metadata only with an empty `kpis` list; PRO users receive
   * the full series. Returns 404 for tickers that do not yet have curated coverage.
   *
   * Coverage today: near-complete for the S&P 500 plus extended universe
   * (900+ tickers). Use `listKpiCoverage()` to enumerate.
   */
  async getKpis(ticker: string): Promise<PreviewResponse<CompanyKpisData>> {
    return this.client.get(
      `/api/v1/stocks/${pathSegment("stocks.getKpis", "ticker", ticker.toUpperCase())}/kpis`,
    );
  }

  /**
   * List every ticker with curated KPI coverage. Returns `{count, tickers: [...]}`
   * with lightweight metadata (ticker, companyName, lastUpdated, kpiCount).
   * Sorted alphabetically by ticker.
   *
   * Auth: API key required, but the call does NOT consume your monthly quota
   * (rate-limit-per-minute still applies).
   */
  async listKpiCoverage(): Promise<KpiCoverageResponse> {
    return this.client.get("/api/v1/stocks/with-kpis");
  }

  /**
   * List the KPI metadata tuples available for a ticker (`id, name, category,
   * chartType`) without paying the cost of the full series payload. Mirrors
   * the `/api/v1/insights/stock/{ticker}/types` precedent.
   *
   * Auth: API key required, no quota cost. 404 if the ticker has no curated KPIs.
   */
  async getKpiTypes(ticker: string): Promise<KpiTypeEntry[]> {
    return this.client.get(
      `/api/v1/stocks/${pathSegment("stocks.getKpiTypes", "ticker", ticker.toUpperCase())}/kpis/types`,
    );
  }

  /**
   * Get the end-of-day options dossier for one stock or ETF: the session's aggregate, its
   * percentile context, the open-interest wall structure with max pain, and the contracts
   * whose volume ran far ahead of their open interest.
   *
   * End of day, not live. `asOf` is the prior trading session and the data refreshes the
   * following morning, so this is positioning, not a quote feed.
   *
   * **`data` is `null` for a ticker outside the covered universe**, which is the most
   * actively optioned US names plus the tracked ETFs, and for a covered ticker with no
   * snapshot yet. An unknown symbol behaves the same way rather than answering 404, so treat
   * a null as "no coverage", never as an error. A covered ticker still building its baseline
   * returns its raw readings with the percentiles omitted.
   *
   * Percentiles compare a ticker to its own trailing history, never to another ticker, so an
   * ETF's readings are not comparable with a single stock's.
   *
   * Tiering: a PRO key always receives the full dossier. A FREE key receives it for the first
   * ten calls each calendar month and a headline-only preview after that, with `isPreview`
   * true; calls that return a null `data` never spend that allowance. The headline preview has
   * no nested objects: its readings arrive flat as `data.ivRank1y`, `data.atmIv`,
   * `data.expectedMove1d`, `data.pcVol`, `data.pcVolPctl1y` and `data.maxPain`. On a FREE key
   * the envelope's `dossierAllowance`, when available, says how many full dossiers are left
   * this calendar month and when the count resets.
   */
  async getOptionsSummary(ticker: string): Promise<PreviewResponse<OptionsSummary | null>> {
    return this.client.get(
      `/api/v1/stocks/${pathSegment("stocks.getOptionsSummary", "ticker", ticker.toUpperCase())}/options/summary`,
    );
  }

  /**
   * Get the daily options aggregates for one stock or ETF as a time series, oldest first.
   * Use it to chart how a reading has trended: implied volatility, put/call flow, skew.
   *
   * Each element has the same shape as the dossier's `latest` aggregate, so a chart built
   * off `getOptionsSummary` reads this series without a second mapping.
   *
   * **A null payload is not how this one reports no coverage.** Unlike
   * {@link Stocks.getOptionsSummary}, an uncovered ticker, an unknown symbol and a covered
   * ticker with nothing stored yet all answer with a populated object whose `series` is
   * empty. Check the array's length, not the payload.
   *
   * The window served is not always the window requested: an unrecognised value clamps to
   * `"1y"` rather than erroring, and a FREE key always receives `"1y"`. Read `data.window`
   * for what you actually got. `"5y"` means all stored history, currently a little over two
   * years, so it can answer with nearly the same series as `"2y"`.
   */
  async getOptionsHistory(
    ticker: string,
    options?: GetOptionsHistoryOptions,
  ): Promise<PreviewResponse<OptionsHistory>> {
    return this.client.get(
      `/api/v1/stocks/${pathSegment("stocks.getOptionsHistory", "ticker", ticker.toUpperCase())}/options/history`,
      options,
    );
  }

  /**
   * Get one stock's or ETF's intraday options series for one session: its numbers at every
   * 15-minute cycle of the intraday board, oldest cycle first.
   *
   * Use it to test an intraday signal against what the board actually showed at each point in
   * the day, then compare it with the session's end-of-day row from
   * {@link Stocks.getOptionsHistory}. Each point carries call and put volume so far, the
   * put/call ratio, the unusual-contract count, the percentile of the largest qualifying
   * contract against the ticker's own year, and the ATM implied volatility. It never carries a
   * contract symbol, strike, price, premium, open interest or print size.
   *
   * **PRO only.** A FREE key receives the standard preview: `isPreview` true, `previewReason`
   * `"PRO_REQUIRED"`, an `upgrade` hint, and `data: null`.
   *
   * **No data is an empty `series`, not a null payload.** A weekend, a holiday, a session from
   * before the history was kept, a ticker outside the board and an unknown symbol all answer
   * with `data.series` empty. `data.missingCycles` lists cycles with no stored history (a cycle
   * that published no board, or one whose history was lost), where the ticker's numbers are
   * unknown rather than zero. `data.cycles` counts the session's stored cycles, so `series` can
   * be shorter. A malformed or future `session` rejects with
   * an `APIError` (status 400, code `invalid_session`). A 503 means the stored series could
   * not be read; it is retried like any other 503 and never answered with a partial series.
   */
  async getOptionsIntradayHistory(
    ticker: string,
    options?: GetOptionsIntradayHistoryOptions,
  ): Promise<PreviewResponse<OptionsIntradayHistory | null>> {
    return this.client.get(
      `/api/v1/stocks/${pathSegment("stocks.getOptionsIntradayHistory", "ticker", ticker.toUpperCase())}/options/intraday-history`,
      options,
    );
  }

  /**
   * Get the SentiSense Rating for one stock: where it ranks against the other stocks rated
   * that day, and the six dimensions the rank is blended from.
   *
   * The Rating is a *relative*, automatically generated research signal, for informational
   * and educational purposes only. It ranks a stock against its cross-section; it is not
   * financial, investment or trading advice and it is not a recommendation about any
   * security. `disclaimer` carries the wording to display alongside a grade. Methodology:
   * https://sentisense.ai/methodology/#sentisense-rating
   *
   * **A discriminated union on `rated`.** `if (rating.rated)` narrows to `score`,
   * `letter`, `percentile`, `composite`, `ratedCount` and `methodologyVersion`; the
   * `else` branch narrows to `reason`, `dimensionsPresent` and `presentDimensions`.
   * Branch on the flag rather than testing a field for `undefined`.
   *
   * **Having no grade is a normal 200, not a 404.** ETFs and tickers outside the swept
   * universe answer with `rated` false, and the composition still arrives so a card can
   * render. Only a ticker that resolves to nothing we track rejects with
   * {@link NotFoundError}; a request with no usable key rejects with
   * {@link AuthenticationError}.
   *
   * `dimensions` always holds all six rows in a fixed order, including the ones with no
   * data, which arrive with `present` false and a `null` percentile. Read `present` first
   * and never read a missing percentile as zero.
   *
   * **`score` and `percentile` are different numbers.** `percentile` is the rank of the
   * blended signals against the day's rated set, and
   * `score = percentile - sum(riskAdjustments.map((a) => a.points))`, floored at 10 when
   * fewer than five dimensions are available and at 0 otherwise. `letter` is the band
   * `score` falls in, at edges 90, 70, 30 and 10, while `bucketLetter` is the band the
   * percentile alone would fall in, so a difference between the two letters is exactly
   * what the conditions cost. `riskConditions` names the active ones, `riskAdjustments`
   * gives the points each cost (graded, up to 12 apiece), and `penaltyPoints` is their
   * sum. `letter` is served as stored, so read it instead of computing your own bucket
   * edges. The five fields arrive from the next API deploy onward and are optional, so a
   * response served before then still parses.
   *
   * For the daily history of a stock's score, ask `client.entityMetrics.getMetrics` for
   * the `sentisense_rating` metric.
   */
  async getRating(ticker: string): Promise<StockRatingResponse> {
    return this.client.get(`/api/v1/rating/${pathSegment("stocks.getRating", "ticker", ticker.toUpperCase())}`);
  }
}
