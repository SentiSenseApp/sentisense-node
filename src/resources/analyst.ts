import type { APIClient } from "../client.js";
import { pathSegment } from "../pathSegment.js";
import type { PreviewResponse } from "../types.js";

export interface AnalystConsensus {
  ticker: string;
  currentPrice: number | null;
  targetLow: number | null;
  targetMean: number | null;
  targetHigh: number | null;
  targetMedian: number | null;
  numberOfAnalysts: number;
  upsidePercent: number | null;
  consensusLabel: string | null;
  recommendationMean: number | null;
  /** PRO-only; zero in the free preview. */
  strongBuy: number;
  /** PRO-only; zero in the free preview. */
  buy: number;
  /** PRO-only; zero in the free preview. */
  hold: number;
  /** PRO-only; zero in the free preview. */
  sell: number;
  /** PRO-only; zero in the free preview. */
  strongSell: number;
  updatedAt: string | null;
  /** As-of instant of the row in epoch seconds. Returned on every tier, free preview included. */
  updatedAtEpoch: number | null;
}

/** One daily observation of the analyst consensus, as observed on `snapshotDate`. */
export interface AnalystConsensusHistoryPoint {
  /** Market-calendar date of the observation, `"YYYY-MM-DD"`. */
  snapshotDate: string;
  /** UTC observation instant, formatted as ISO-8601 with whole seconds. */
  observedAt: string;
  /** UTC observation instant in epoch seconds. */
  observedAtEpoch: number;
  /**
   * @deprecated Always an empty string; do not read it. Kept so existing code keeps
   * working, and will be removed in a future release.
   */
  source: string;
  /**
   * `false` when the vendor panel did not come back that day and the distribution
   * counts are carried forward.
   */
  countsObserved: boolean;
  currentPrice: number | null;
  targetLow: number | null;
  targetMean: number | null;
  /** `null` in a free preview. */
  targetMedian: number | null;
  targetHigh: number | null;
  numberOfAnalysts: number;
  upsidePercent: number | null;
  /** `null` in a free preview. */
  recommendationMean: number | null;
  /** `null` in a free preview. */
  strongBuy: number | null;
  /** `null` in a free preview. */
  buy: number | null;
  /** `null` in a free preview. */
  hold: number | null;
  /** `null` in a free preview. */
  sell: number | null;
  /** `null` in a free preview. */
  strongSell: number | null;
  consensusLabel: string | null;
}

export interface AnalystConsensusHistory {
  ticker: string;
  /** Inclusive first date of the served window, `"YYYY-MM-DD"`. */
  from: string;
  /** Inclusive last date of the served window, `"YYYY-MM-DD"`. */
  to: string;
  /** Rows returned after the limit and any free-preview clipping. */
  count: number;
  /** Daily observations ordered by `snapshotDate` ascending. */
  history: AnalystConsensusHistoryPoint[];
}

/** One recorded call associated with a stock move. */
export interface AnalystCalledItCall {
  firm: string;
  /** Always present; `null` when the publisher named nobody. */
  analystName: string | null;
  attribution: "firm" | "analyst";
  priceTarget: number | null;
  priorPriceTarget: number | null;
  /** Publication date, `"YYYY-MM-DD"`. */
  publishedOn: string;
  daysBeforeMove: number;
}

/** Factual call history as recorded when a stock moved 20% or more over five sessions. */
export interface AnalystCalledItMove {
  insightId: string;
  /** When the observation was generated, in epoch seconds. */
  generatedAt: number;
  /** First session date, `"YYYY-MM-DD"`. */
  moveStartDate: string;
  /** Last session date, `"YYYY-MM-DD"`. */
  moveEndDate: string;
  movePct: number;
  moveWindowSessions: number;
  lookbackDays: number;
  /** Move-level counts remain intact in a free preview. */
  coveringFirms: number;
  revisedWithMove: number;
  revisedAgainstMove: number;
  leftUnchanged: number;
  /** PRO: all recorded calls. FREE: up to five on the newest move. */
  calls: AnalystCalledItCall[];
}

export interface GetAnalystCalledItOptions {
  /**
   * Maximum moves, newest first. Default 10; minimum 1, maximum 50.
   * The API rejects values below 1 and clamps values above 50.
   */
  limit?: number;
}

export interface AnalystAction {
  ticker: string;
  actionDate: string;
  firm: string;
  /** UPGRADE, DOWNGRADE, INITIATE, REITERATE, OTHER */
  actionType: string;
  fromGrade: string | null;
  toGrade: string | null;
  /**
   * The price target the firm stated with this action, raw as stated on the day. `null`
   * when the firm stated none or the row is not covered, never zero. PRO (and sample
   * companies): every free preview row carries `null`. On {@link Analyst.actions}, rows
   * dated before a split of the ticker carry `null`, because firms do not restate old
   * targets. Absent on older responses.
   */
  priceTarget?: number | null;
  /**
   * The target the firm moved from, as stated with this action; read the pair as
   * "400 to 200". `null` when we hold none, when the firm kept its target unchanged, and
   * always when `priceTarget` is `null`. Same PRO and split rules as `priceTarget`.
   * Absent on older responses.
   */
  priorPriceTarget?: number | null;
}

/** Which forward period an {@link AnalystEstimate} covers. */
export type AnalystEstimatePeriodType =
  | "CURRENT_QUARTER"
  | "NEXT_QUARTER"
  | "CURRENT_YEAR"
  | "NEXT_YEAR";

/** Consensus EPS estimate for one forward period. */
export interface AnalystEstimate {
  /**
   * Period label as sent by the API: usually a date such as `"2026-10-29"` for the
   * current quarter (a relative code such as `"0q"` when no date is known yet), a
   * relative code such as `"+1q"`, `"0y"` or `"+1y"` otherwise. Use
   * `periodType` to tell periods apart.
   */
  periodLabel: string | null;
  periodType: AnalystEstimatePeriodType | null;
  /**
   * EPS basis of the company's latest reported quarter, which the estimate is assumed to share.
   * On `CURRENT_QUARTER` and `NEXT_QUARTER` rows only. Absent on older responses.
   */
  epsBasis?: "gaap" | "adjusted" | "unknown";
  /**
   * Last day of the fiscal period the row estimates, ISO `"YYYY-MM-DD"`, in the company's
   * own fiscal calendar. `null` when not known. Absent on older responses.
   */
  fiscalPeriodEnd?: string | null;
  /**
   * Fiscal quarter the row estimates, in the company's own fiscal calendar, such as
   * `"Q3 2026"`: the same label as `fiscalQuarter` on the earnings calendar. Quarter rows
   * only: `null` on the year rows, and `null` when the quarter is not established. Absent
   * on older responses.
   */
  fiscalQuarter?: string | null;
  /**
   * Month and year in which the estimated quarter ends, such as `"Jan 2027"`, read from the
   * row's fiscal period end. A quarter that closes in the first days of a month (a 52/53-week
   * year) names that month. Quarter rows only: `null` on the year rows, and `null` when not
   * established. Absent on older responses.
   */
  calendarPeriod?: string | null;
  /** Lowest analyst EPS estimate for the period. */
  estimateLow: number | null;
  /** Mean analyst EPS estimate for the period. */
  estimateMean: number | null;
  /** Highest analyst EPS estimate for the period. */
  estimateHigh: number | null;
  /** Analysts contributing to the estimate. */
  numberOfAnalysts: number | null;
  /**
   * Lowest analyst revenue estimate for the period, in US dollars (absolute, not millions).
   * `null` when the row carries no revenue estimate, which includes every company that does
   * not report in US dollars. Absent on older responses.
   */
  revenueLow?: number | null;
  /** Mean analyst revenue estimate, in US dollars. Same `null` rule as `revenueLow`. */
  revenueMean?: number | null;
  /** Highest analyst revenue estimate, in US dollars. Same `null` rule as `revenueLow`. */
  revenueHigh?: number | null;
  /**
   * Analysts contributing a revenue estimate, counted separately from `numberOfAnalysts`.
   * Same `null` rule as `revenueLow`.
   */
  numberOfAnalystsRevenue?: number | null;
  [key: string]: unknown;
}

/** Reported EPS against the consensus estimate for one past report. */
export interface AnalystEarningsSurprise {
  /** Period label as sent by the API, e.g. `"2026-07-30"`. */
  periodLabel: string | null;
  /** ISO date `"YYYY-MM-DD"` the results were reported. */
  reportDate: string | null;
  /** Consensus EPS estimate going into the report. */
  estimateEps: number | null;
  /** Reported EPS. */
  actualEps: number | null;
  /** Basis `actualEps` is stated on. Absent on older responses. */
  epsBasis?: "gaap" | "adjusted" | "unknown";
  /**
   * Revenue the company reported for the quarter, in whole units of its statement currency.
   * `null` when the quarter or its revenue line cannot be established. Absent on older responses.
   */
  actualRevenue?: number | null;
  /**
   * As sent by the API: a fraction rounded to 2 decimals (0.07 = 7%), despite the name.
   */
  surprisePercent: number | null;
  /**
   * Signed true percent: (actualEps - estimateEps) * 100 / abs(estimateEps),
   * rounded half-up to 2 decimals. Null when either EPS is missing or the estimate
   * is zero. The legacy surprisePercent fraction is unchanged.
   */
  surprisePct?: number | null;
  [key: string]: unknown;
}

export interface AnalystEstimatesResponse {
  /**
   * The listing the per-share figures are quoted for. Estimates are stored under a
   * company's primary share class, so `BRK-A` answers `"BRK.B"` and `GOOG` answers
   * `"GOOGL"`. Absent on older responses.
   */
  ticker?: string;
  estimates: AnalystEstimate[];
  surprises: AnalystEarningsSurprise[];
}

export interface GetAnalystActionsOptions {
  /** Days of history to return. Default 90. */
  lookbackDays?: number;
}

export interface GetAnalystConsensusHistoryOptions {
  /** First snapshot date, inclusive, as `"YYYY-MM-DD"`. */
  from?: string;
  /** Last snapshot date, inclusive, as `"YYYY-MM-DD"`. */
  to?: string;
  /** Maximum rows to return, 1 to 366. Omitted, the API uses 90. */
  limit?: number;
}

export interface GetAnalystMarketActivityOptions {
  /** Days of history to return. Default 30. */
  lookbackDays?: number;
  /** Page size. Defaults to 50 and caps at 500. */
  limit?: number;
  /** Matching actions to skip. Default 0. */
  offset?: number;
  /** Filter by any of UPGRADE, DOWNGRADE, INITIATE, REITERATE or OTHER. */
  actionTypes?: string[];
}

/** A named analyst, as referenced from a note. */
export interface AnalystRef {
  /**
   * Addresses `analyst.profile(slug)` and `analyst.calls(slug)`. `null` when we hold no
   * profile for the named analyst; the `name` is still returned.
   */
  slug: string | null;
  name: string;
}

/** One price target note. */
export interface AnalystNote {
  /** ISO date the note was published, `"YYYY-MM-DD"`. */
  publishedDate: string;
  /**
   * The individual named on the note, or `null` when the report named nobody.
   * Absent means the report did not identify one, never that the note did not happen.
   */
  analyst: AnalystRef | null;
  priceTarget: number | null;
  adjPriceTarget: number | null;
  priceWhenPosted: number | null;
  newsTitle: string | null;
  newsUrl: string | null;
  newsPublisher: string | null;
}

/** A firm's most recent rating action. Published at firm level, with no individual attached. */
export interface AnalystFirmRating {
  rating: string | null;
  priorRating: string | null;
  /** UPGRADE, DOWNGRADE, INITIATE, REITERATE, OTHER */
  actionType: string | null;
  /** ISO date of the action, `"YYYY-MM-DD"`. */
  date: string | null;
}

/** A named analyst on a firm's desk, as it appears on a coverage row. */
export interface AnalystCoverageAnalyst {
  /**
   * Addresses `analyst.profile(slug)` and `analyst.calls(slug)`. `null` for a named
   * analyst we hold no profile for; the row keeps the `name` rather than being dropped.
   */
  slug: string | null;
  name: string;
  noteCount: number;
  firstNote: string | null;
  lastNote: string | null;
  latestPriceTarget: number | null;
}

/** One firm covering the ticker. */
export interface AnalystCoverageFirm {
  firm: string;
  /** Individuals we can name on this desk. Possibly empty: not every note names one. */
  analysts: AnalystCoverageAnalyst[];
  /** This firm's price target notes in the window. `0` on a rating-only firm. */
  noteCount: number;
  attributedNoteCount: number;
  unattributedNoteCount: number;
  /** ISO dates bounding this firm's notes. `null` on a rating-only firm. */
  firstNote: string | null;
  lastNote: string | null;
  /** The firm's most recent note. `null` on a rating-only firm, so read `noteCount` first. */
  latestNote: AnalystNote | null;
  firmRating: AnalystFirmRating | null;
}

/**
 * Covering firms counted by the tier of their current rating. Counted over the whole
 * book before the free truncation, so `buy + hold + sell + unrated === total` and a free
 * key reads the same numbers as a PRO one.
 */
export interface AnalystRatingBuckets {
  /** Buy-tier grades: Buy, Overweight, Outperform, Strong Buy, Sector Outperform. */
  buy: number;
  /** Hold-tier grades: Hold, Neutral, Equal-Weight, Market Perform. */
  hold: number;
  /** Sell-tier grades. */
  sell: number;
  /** No current rating on record (a price-target-only desk), or a grade we do not recognise. */
  unrated: number;
  /** Every covering firm. Equals `firmCount`. */
  total: number;
}

export interface AnalystCoverage {
  ticker: string;
  /** Window actually applied after clamping, in days. */
  windowDays: number;
  /** ISO date the response was built. */
  asOf: string;
  /** Firms with at least one note **or** one rating action in the window. */
  firmCount: number;
  /**
   * How many of `firmCount` appear on a rating action alone. Firms that published a
   * target are `firmCount - ratingOnlyFirmCount`.
   */
  ratingOnlyFirmCount: number;
  /**
   * The same firms split by the tier of their current rating. A different population from
   * `strongBuy`..`strongSell` on the consensus endpoint, which report the provider's
   * analyst survey rather than the firms in this book, so do not reconcile the two.
   */
  ratingBuckets?: AnalystRatingBuckets;
  namedAnalystCount: number;
  noteCount: number;
  /** Notes that name an individual. */
  attributedNoteCount: number;
  /** Notes that name no individual. */
  unattributedNoteCount: number;
  /** Plain-language statement of what an absent name means. */
  attributionNote: string;
  /** Firm rows, most recently active first. PRO: all. FREE: 5. */
  coverage: AnalystCoverageFirm[];
}

/** One firm an analyst has published under. */
export interface AnalystFirmTenure {
  firm: string;
  /** ISO date of the earliest note we hold from this analyst at this firm. */
  firstSeen: string;
  /** ISO date of the most recent one. */
  lastSeen: string;
  mostRecent: boolean;
}

/** One ticker in an analyst's coverage book. */
export interface AnalystCoverageBookEntry {
  ticker: string;
  noteCount: number;
  firstNote: string | null;
  lastNote: string | null;
  latestPriceTarget: number | null;
  latestFirm: string | null;
}

export interface AnalystProfile {
  slug: string;
  name: string;
  /** `"sell_side_equity"` */
  role: string;
  /** Where this analyst last published, which is not necessarily where they work today. */
  mostRecentFirm: string | null;
  firms: AnalystFirmTenure[];
  firstSeen: string | null;
  lastSeen: string | null;
  /** Price target notes attributed to this analyst. */
  noteCount: number;
  /** Distinct tickers covered. */
  tickerCount: number;
  /** PRO: the full book. FREE: the 5 most recently covered tickers. */
  coverage: AnalystCoverageBookEntry[];
}

/** One row of an analyst's call history. */
export interface AnalystCall {
  /** ISO date the note was published, `"YYYY-MM-DD"`. Day granularity on purpose. */
  publishedDate: string;
  ticker: string;
  /** The firm this analyst published under at the time. */
  firm: string;
  priceTarget: number | null;
  adjPriceTarget: number | null;
  priceWhenPosted: number | null;
  newsTitle: string | null;
  newsUrl: string | null;
  newsPublisher: string | null;
}

export interface GetAnalystCoverageOptions {
  /**
   * Coverage window in days, 1 to 1825. Omitted, the API applies its own default of
   * 365. Values above the cap are clamped rather than rejected, and `data.windowDays`
   * reports the window actually applied.
   */
  lookbackDays?: number;
}

export interface GetAnalystCallsOptions {
  /** Page size, 1 to 200. Omitted, the API applies its own default of 25. */
  limit?: number;
  /** Rows to skip. Omitted, the API starts at 0. */
  offset?: number;
}

/**
 * Wall Street analyst coverage: aggregate price targets, recommendation distribution,
 * recent upgrade/downgrade actions, and forward EPS estimates with earnings surprise history.
 *
 * Free users receive the price target band (low/mean/high + analyst count + consensus label)
 * in full -- it powers the public projection cone. The buy/hold/sell distribution counts
 * and full action/estimate history are PRO-only.
 */
export class Analyst {
  constructor(private client: APIClient) {}

  /**
   * Get the aggregate Wall Street consensus for a ticker. Returns 404 if no
   * coverage exists.
   */
  async consensus(
    ticker: string,
  ): Promise<PreviewResponse<AnalystConsensus>> {
    return this.client.get(
      `/api/v1/analyst/${pathSegment("analyst.consensus", "ticker", ticker.toUpperCase())}/consensus`,
    );
  }

  /**
   * Get daily consensus observations, ordered by `snapshotDate` ascending.
   * Each row describes the target fields as observed on that date. When
   * `countsObserved` is `false`, the vendor panel did not come back that day and the
   * distribution counts are carried forward.
   *
   * A PRO key receives the requested window. A FREE key receives the last 30 days;
   * `targetMedian`, `recommendationMean`, and the five distribution fields are `null`.
   * The envelope's `totalCount` still sizes the full requested window.
   */
  async consensusHistory(
    ticker: string,
    options?: GetAnalystConsensusHistoryOptions,
  ): Promise<PreviewResponse<AnalystConsensusHistory>> {
    return this.client.get(
      `/api/v1/analyst/${pathSegment("analyst.consensusHistory", "ticker", ticker.toUpperCase())}/consensus/history`,
      options,
    );
  }

  /**
   * Get factual call history as recorded when a stock moved 20% or more over five
   * sessions, newest move first by `moveEndDate`.
   *
   * PRO receives full moves and calls. FREE receives the newest move with up to five
   * calls and all move-level counts intact. The envelope's `totalCount` counts all
   * available moves before the limit. A known stock with no qualifying move returns
   * an empty `moves` array. Each call includes `analystName`: it is `null`, never
   * absent, when the publisher named nobody.
   */
  async calledIt(
    ticker: string,
    options?: GetAnalystCalledItOptions,
  ): Promise<PreviewResponse<{ ticker: string; count: number; moves: AnalystCalledItMove[] }>> {
    return this.client.get(
      `/api/v1/analyst/${pathSegment("analyst.calledIt", "ticker", ticker.toUpperCase())}/called-it`,
      options,
    );
  }

  /**
   * Get recent analyst upgrade/downgrade actions for a ticker, newest first.
   * Free users receive the 3 most recent.
   *
   * Each row carries `priceTarget`, the target the firm stated with the action, and
   * `priorPriceTarget`, the target it moved from (PRO; `null` on free preview rows,
   * `null` when the firm stated none or kept its target unchanged).
   */
  async actions(
    ticker: string,
    options?: GetAnalystActionsOptions,
  ): Promise<PreviewResponse<AnalystAction[]>> {
    return this.client.get(
      `/api/v1/analyst/${pathSegment("analyst.actions", "ticker", ticker.toUpperCase())}/actions`,
      options,
    );
  }

  /**
   * Get forward EPS estimates and earnings surprise history for a ticker.
   * Free users receive 1 estimate (current quarter) plus the 2 most recent surprises.
   */
  async estimates(
    ticker: string,
  ): Promise<PreviewResponse<AnalystEstimatesResponse>> {
    return this.client.get(
      `/api/v1/analyst/${pathSegment("analyst.estimates", "ticker", ticker.toUpperCase())}/estimates`,
    );
  }

  /**
   * Get market-wide recent analyst actions across all covered tickers, newest first.
   * Free keys can read the first 50 matching actions. PRO keys can page through the full window.
   *
   * Rows carry the same `priceTarget` and `priorPriceTarget` as {@link actions} (PRO;
   * `null` on free preview rows). This feed does not check for stock splits, so for a
   * stock that split inside the window, read its targets from {@link actions}.
   */
  async marketActivity(
    options?: GetAnalystMarketActivityOptions,
  ): Promise<PreviewResponse<AnalystAction[]>> {
    const { actionTypes, ...rest } = options ?? {};
    return this.client.get("/api/v1/analyst/activity", {
      ...rest,
      actionTypes: actionTypes?.join(",") || undefined,
    });
  }

  /**
   * Get who covers a ticker and what they most recently said, grouped by firm, most
   * recently active firm first.
   *
   * This is the one-call answer to "who covers AMD and what do they say". Each row in
   * `data.coverage` is a firm, the individual analysts we can name on that firm's desk,
   * that firm's most recent price target note, and that firm's most recent rating action.
   *
   * A PRO key receives every firm. A FREE key receives the 5 most recently active firms
   * with every response-level count intact, so the counts describe the full window even
   * when the rows do not.
   *
   * Two shapes to read rather than assume. **A firm can cover a stock without publishing
   * a price target**, because coverage means a note or a rating action in the window: that
   * row carries `noteCount: 0`, a `null` `latestNote` and a populated `firmRating`, so
   * read `noteCount` on the row instead of expecting a note. And **not every note names
   * its analyst**, at a rate that is a property of the publisher and varies enormously by
   * ticker, so a firm can appear with an empty `analysts` array and a non-zero
   * `noteCount`, and `latestNote.analyst` can be `null`. Read `attributedNoteCount` and
   * `unattributedNoteCount` off the response you received rather than hardcoding a rate.
   *
   * `firmRating` belongs to the firm, not to a person: rating actions are published at
   * firm level with no individual attached.
   *
   * Each named analyst carries the `slug` that addresses {@link profile} and
   * {@link calls}, so a coverage response is the natural entry point into a person.
   */
  async coverage(
    ticker: string,
    options?: GetAnalystCoverageOptions,
  ): Promise<PreviewResponse<AnalystCoverage>> {
    return this.client.get(
      `/api/v1/analyst/${pathSegment("analyst.coverage", "ticker", ticker.toUpperCase())}/coverage`,
      options,
    );
  }

  /**
   * Get one analyst: the firms they have published under, the window of notes we hold at
   * each, and the tickers they cover. Throws `NotFoundError` when the slug matches no
   * analyst.
   *
   * A PRO key receives the full book. A FREE key receives the profile with
   * `data.coverage` truncated to the 5 most recently covered tickers, and the envelope's
   * `totalCount` reporting how many there are in full.
   *
   * `firstSeen` and `lastSeen` are observation windows, not employment dates: they bound
   * the notes we hold from that analyst at that firm. `mostRecentFirm` says where they
   * last published, not where they work today. Do not render either as a hire or
   * departure date.
   *
   * This is call history, not a scorecard. There is no accuracy score, hit rate or
   * ranking here, and nothing in the response should be read as a rating of the person.
   *
   * @param slug Analyst slug, lowercased and hyphenated (e.g. `"dan-ives"`). You do not
   *   have to guess one: every named analyst in a {@link coverage} response carries it.
   */
  async profile(slug: string): Promise<PreviewResponse<AnalystProfile>> {
    return this.client.get(
      `/api/v1/analyst/people/${pathSegment("analyst.profile", "slug", slug)}`,
    );
  }

  /**
   * Get one analyst's price target notes, newest first, paged. Throws `NotFoundError`
   * when the slug matches no analyst, which keeps "this analyst has published nothing we
   * hold" (an empty page) distinguishable from "this analyst does not exist".
   *
   * Ordered by published date descending with the row id as the final tie-break, a total
   * order, so walking the history with `offset` never drops or repeats a row. That
   * matters more than it looks: a single roundup article carries several of one analyst's
   * notes at an identical timestamp.
   *
   * A FREE key receives the first 25 rows as a complete response (`isPreview: false`);
   * asking for a larger `limit` or an `offset` past row 25 returns the free in-allowance
   * slice with `previewReason: "PRO_REQUIRED"`. A PRO key pages the whole history. The
   * envelope's `totalCount` is the analyst's whole attributed history rather than the page
   * size, so `offset + data.length < totalCount` tells you another page is available.
   *
   * Dates are day granularity on purpose. Publisher timestamps are not comparable across
   * sources, so a time of day would advertise precision the data does not have.
   */
  async calls(
    slug: string,
    options?: GetAnalystCallsOptions,
  ): Promise<PreviewResponse<AnalystCall[]>> {
    return this.client.get(
      `/api/v1/analyst/people/${pathSegment("analyst.calls", "slug", slug)}/calls`,
      options,
    );
  }
}
