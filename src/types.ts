// ── Client options ──────────────────────────────────────────

export interface SentiSenseOptions {
  /**
   * Sent as `X-SentiSense-API-Key`. When omitted or empty, the `SENTISENSE_API_KEY`
   * environment variable is used where a process environment exists. When neither gives a key,
   * the constructor throws an `AuthenticationError`. Pass `null` to send no key on purpose.
   */
  apiKey?: string | null;
  baseUrl?: string;
  /** Milliseconds to wait for each response. Default 30000. */
  timeout?: number;
  /**
   * Retries with backoff for temporary DNS failures (`EAI_AGAIN`), dropped connections,
   * timeouts, per-minute 429s and server errors. Refused connections and unknown hosts
   * (`ENOTFOUND` or `EAI_NONAME`) fail immediately. Default 3. Set 0 to handle retries yourself.
   */
  maxRetries?: number;
  /**
   * The `fetch` to send requests with, in place of the global one. Use it to go through a
   * proxy, or to add logging or tests. It receives the full URL and a {@link FetchRequestInit},
   * and returns a response; the global `fetch` and undici's both fit as they are.
   *
   * Node's built-in `fetch` ignores `HTTPS_PROXY` unless `NODE_USE_ENV_PROXY=1` is set on a
   * Node version that supports it. Otherwise pass undici's `fetch` with a proxy agent:
   *
   * ```ts
   * import { fetch, EnvHttpProxyAgent } from "undici";
   * const dispatcher = new EnvHttpProxyAgent(); // reads HTTPS_PROXY and NO_PROXY
   * const client = new SentiSense({ fetch: (url, init) => fetch(url, { ...init, dispatcher }) });
   * ```
   */
  fetch?: FetchFunction;
  /**
   * Extra token appended to the `User-Agent`, after `sentisense-node/{version}`.
   *
   * Use it to say what is calling on top of the SDK, so your traffic is legible in your own
   * logs and in ours: a tool name and version (`"my-bot/1.4"`), and optionally an agent
   * label (`"agent/research-desk"`). Node only, since browsers set the header themselves.
   *
   * Carriage returns and newlines are collapsed to spaces before the header is built, and an
   * empty or whitespace-only value is ignored.
   */
  userAgentSuffix?: string;
}

/** The request the client hands to its `fetch`: always a plain object of these four fields. */
export interface FetchRequestInit {
  method: string;
  headers: Record<string, string>;
  /** The JSON body of a POST; `undefined` on a GET. */
  body?: string;
  /** Aborted when the client's `timeout` passes. */
  signal: AbortSignal;
}

/**
 * The parts of a `Response` the client reads. A standard `Response` has them all; they are
 * listed so a `fetch` with its own `Response` type (undici's, for one) fits without a cast.
 */
export interface FetchResponse {
  readonly status: number;
  readonly ok: boolean;
  readonly statusText: string;
  readonly headers: { get(name: string): string | null };
  readonly body?: { cancel(reason?: unknown): Promise<void> } | null;
  json(): Promise<unknown>;
  clone(): FetchResponse;
}

/**
 * The `fetch` the client calls: the full URL and a {@link FetchRequestInit} in, a response out.
 * The global `fetch` fits, and so do undici's and wrappers around either.
 */
export type FetchFunction = (url: string, init: FetchRequestInit) => Promise<FetchResponse>;

// ── Stocks ──────────────────────────────────────────────────

export interface StockPrice {
  ticker: string;
  /** Cache expiration in Unix epoch seconds. */
  expiresEpochSecond?: number;
  /** Regular-session price, delayed 15 minutes. During RTH: the most recent regular-session value. Otherwise: most recent RTH close. */
  currentPrice: number;
  change: number;
  changePercent: number;
  previousClose: number;
  /** Regular-session volume. */
  volume: number;
  /** Unix timestamp in milliseconds of when this response was served. Not the age of the price: it tracks the current clock regardless of how old the value is. */
  timestamp: number;
  /**
   * Unix timestamp in milliseconds of the market data behind `currentPrice`. Read this for
   * freshness rather than `timestamp`. Absent outside regular hours, and whenever the upstream
   * data carries no time of its own, so treat an absent value as unknown age, not as fresh.
   */
  priceAsOf?: number;
  /** Extended-hours view (pre-market or after-hours). Null/absent during RTH, overnight, and weekends. */
  extendedHours?: ExtendedHoursInfo | null;
  /**
   * Listing lifecycle. Absent for an ordinarily listed stock, which is almost every ticker.
   *
   * `"DELISTED"` means the company no longer trades publicly and EVERY price field above is
   * frozen at the last trade before {@link delistedDate}. It is not a live price, so do not
   * render `changePercent` as a market move.
   *
   * `"PENDING_DELISTING"` means a merger or take-private is scheduled but the stock still
   * trades normally, so the figures above ARE current. Treat it as informational, never as a
   * data-quality warning.
   */
  listingStatus?: 'DELISTED' | 'PENDING_DELISTING';
  /** ISO date (YYYY-MM-DD) trading stopped. Absent unless `listingStatus` is `DELISTED`. */
  delistedDate?: string;
  /** Why it delisted. Absent unless `listingStatus` is `DELISTED`. */
  delistingReason?: 'acquired' | 'take_private' | 'bankruptcy' | 'exchange_rule' | 'merged';
}

/**
 * Extended-hours session view embedded in price / quote responses when the snapshot sees
 * pre-market (04:00–09:30 ET) or after-hours (16:00–20:00 ET) activity. `change` and
 * `changePercent` are computed by the server vs the regular-session `currentPrice`.
 */
export interface ExtendedHoursInfo {
  session: "pre" | "post";
  /** The three are absent or `null` for an account without market prices. */
  price?: number | null;
  change?: number | null;
  changePercent?: number | null;
}

/**
 * Aggregate quote snapshot from GET /api/v1/stocks/{ticker}/quote.
 *
 * The API leaves a field with no value out of the body rather than sending `null`, so the
 * optional fields below are absent, not null, when there is nothing to report.
 */
export interface StockQuote {
  ticker: string;
  /** Regular-session price, delayed 15 minutes. During RTH: the most recent regular-session value. Otherwise: most recent RTH close. */
  currentPrice?: number | null;
  change?: number | null;
  changePercent?: number | null;
  /** Session volume. Absent when the API has no volume for the symbol. */
  volume?: number | null;
  open?: number | null;
  dayHigh?: number | null;
  dayLow?: number | null;
  previousClose?: number | null;
  /** 52-week high. Absent when unavailable. */
  week52High?: number | null;
  /** 52-week low. Absent when unavailable. */
  week52Low?: number | null;
  /** Market capitalization in US dollars. Absent when unknown, as on a fund's stock quote. */
  marketCap?: number | null;
  /**
   * Trailing P/E. Absent when it is not computed: when trailing EPS is not positive, or for a
   * foreign filer whose EPS is in a different currency from the price (see `reportedCurrency`).
   * It is absent whenever it has no value, as on a fund's stock quote.
   */
  peRatio?: number | null;
  /**
   * Trailing-twelve-month EPS, in the currency `reportedCurrency` names, which is not
   * necessarily US dollars: a foreign filer's EPS is served in its home currency, so do not
   * compare it with the dollar price without converting. Absent when unavailable, as on a fund's
   * stock quote.
   */
  epsTTM?: number | null;
  /**
   * Trailing dividend yield as a fraction, not as percentage points: 0.031 is a 3.1% yield.
   * This differs from {@link StockQuote.changePercent}, which is already in percentage points.
   * Absent for a stock that pays no dividend.
   */
  dividendYield?: number | null;
  /** 200-day simple moving average of daily closes. Absent when fewer than 200 trading days of history exist. */
  movingAverage200Day?: number | null;
  /**
   * Currency the issuer reports its financials in ("USD", "TWD", "JPY", ...). Absent when
   * the currency is unknown, which is not the same as implicitly USD. Same field and same
   * meaning as {@link Fundamentals.reportedCurrency}.
   *
   * Price fields on this response are always in the listing currency of the quoted symbol,
   * so on an ADR filing in a home currency the price and the per-share statement figures are
   * in different units. In that case `peRatio`, which would divide one by the other, is omitted
   * rather than computed, so treat it as possibly absent, not zero. `epsTTM` is still served, in
   * the currency named here.
   */
  reportedCurrency?: string;
  /**
   * Listing lifecycle. Absent for an ordinarily listed stock, which is almost every ticker.
   *
   * `"DELISTED"` means the company no longer trades publicly and EVERY price field above is
   * frozen at the last trade before {@link delistedDate}. It is not a live quote, so do not
   * render `changePercent` as a market move.
   *
   * `"PENDING_DELISTING"` means a merger or take-private is scheduled but the stock still
   * trades and reports normally, so the figures above ARE current. Treat it as informational,
   * never as a data-quality warning.
   */
  listingStatus?: 'DELISTED' | 'PENDING_DELISTING';
  /** ISO date (YYYY-MM-DD) trading stopped. Absent unless `listingStatus` is `DELISTED`. */
  delistedDate?: string;
  /** Why it delisted. Absent unless `listingStatus` is `DELISTED`. */
  delistingReason?: 'acquired' | 'take_private' | 'bankruptcy' | 'exchange_rule' | 'merged';
  /** Unix timestamp in milliseconds of when this response was served. Not the age of the price. */
  timestamp: number | null;
  /**
   * Unix timestamp in milliseconds of the market data behind `currentPrice`. Read this for
   * freshness rather than `timestamp`. Absent outside regular hours, and whenever the upstream
   * data carries no time of its own, so treat an absent value as unknown age, not as fresh.
   */
  priceAsOf?: number;
  /** Extended-hours view (pre-market or after-hours). Null/absent during RTH, overnight, and weekends. */
  extendedHours?: ExtendedHoursInfo | null;
  /**
   * Present when the symbol is a fund covered by the ETF quote: API paths that answer it with
   * the fund's own fields (AUM, expense ratio, NAV, inception date), such as
   * `["/api/v1/etfs/SPY/quote"]`. Call `etfs.quote()` for those. Absent for stocks and for
   * funds the ETF quote does not cover.
   */
  seeInstead?: string[];
}

export interface StockSocialDominance {
  value: number;
  rank: number;
  percentile: number;
}

/**
 * One separately listed share class of a company, as carried in `shareClasses`
 * on {@link StockProfile} and on the primary class's {@link StockDetail} row.
 */
export interface ShareClass {
  /** The class's ticker, e.g. `"BRK.A"`. */
  ticker: string;
  /** `true` for the company's primary class, which is always listed first. */
  primary: boolean;
}

/**
 * Stock with company name and entity metadata.
 *
 * The API names the company in two fields: `simpleName` is the short display name
 * ("Agilent") and `companyName` is the legal name ("Agilent Technologies, Inc.").
 */
export interface StockDetail {
  ticker: string;
  /** Short display name, e.g. "Agilent". */
  simpleName: string;
  /** Legal name, e.g. "Agilent Technologies, Inc.". */
  companyName: string;
  kbEntityId?: string;
  urlSlug?: string;
  /** Brand hex colour. Null for roughly two thirds of the universe. */
  brandColor?: string | null;
  socialDominance?: StockSocialDominance | null;
  /**
   * Present only on the row of a company whose separately listed classes are tracked
   * as one company: every class, primary first (the `GOOGL` row lists `GOOGL` then
   * `GOOG`). Those other classes have no row of their own. Absent on every other row.
   */
  shareClasses?: ShareClass[];
}

export interface SimilarStock {
  symbol: string;
  name: string;
  /** Absent or `null` for an account without market prices. */
  price?: number | null;
  changePercent?: number | null;
}

/** One ETF that holds a given stock. Returned by `stocks.getEtfs`. */
export interface EtfMembership {
  /** The fund's ticker. */
  etfTicker: string;
  /** The fund's name; the fund ticker when no name is known. */
  etfName: string;
  /**
   * The stock's weight in the fund as a percentage (0 to 100, so `7.1` means 7.1%). For a
   * company with several listed share classes (GOOGL and GOOG, BRK.B and BRK.A) it is the
   * combined weight of all the classes in that fund, and every class returns the same rows.
   */
  weightPct: number;
  /**
   * ISO date `YYYY-MM-DD` of this fund's holdings file. It is per fund, so rows in one
   * response can carry different dates. May be absent.
   */
  asOfDate?: string;
}

export interface StockImage {
  iconUrl: string | null;
  logoUrl: string | null;
}

export interface StockProfile {
  ticker: string;
  name: string;
  ceo?: string;
  sector?: string;
  industry?: string;
  marketCap?: number;
  description?: string;
  /**
   * Listing lifecycle. Absent for an ordinarily listed stock. See {@link StockPrice.listingStatus}
   * for what `"DELISTED"` and `"PENDING_DELISTING"` mean for the rest of the payload.
   */
  listingStatus?: 'DELISTED' | 'PENDING_DELISTING';
  /** ISO date (YYYY-MM-DD) trading stopped. Absent unless `listingStatus` is `DELISTED`. */
  delistedDate?: string;
  /** Why it delisted. Absent unless `listingStatus` is `DELISTED`. */
  delistingReason?: 'acquired' | 'take_private' | 'bankruptcy' | 'exchange_rule' | 'merged';
  /**
   * For a tracked ETF ticker, the curated landscape card image for the fund: the
   * same value returned by {@link EtfInfo.imageUrl}. Separate from `logoUrl` and
   * `iconUrl`, which are square branding marks. Absent when no curated image is
   * assigned, and for ordinary stocks.
   */
  imageUrl?: string | null;
  /**
   * Every separately listed class of a multi-class company, primary first: `GOOGL`
   * then `GOOG`, `BRK.B` then `BRK.A`, `ZG` then `Z`. The same whichever class you
   * request. Absent for a single-class company and for ETFs.
   */
  shareClasses?: ShareClass[];
  [key: string]: unknown;
}

/**
 * An ontology entity related to a stock (a person, product, partner and so on), as
 * returned by `stocks.getEntities()`.
 *
 * Address the entity by `urlSlug` (the handle the metric and document endpoints take) and
 * label it with `displayName`.
 */
export type StockEntity = {
  /** Human-readable name, e.g. `"Tim Cook"`. */
  displayName: string;
  /** Entity type, e.g. `"PERSON"`, `"COMPANY"`, `"PRODUCT_OR_SERVICE"`. */
  type: string;
  /** Ticker of the stock this entity is related to. */
  relatedStock?: string | null;
  /** Handle the metric and document endpoints address this entity by. `null` when it has none. */
  urlSlug?: string | null;
  /** A person's title, e.g. `"Executive Chairman"`. `null` for non-people. */
  title?: string | null;
  /** A product's category. `null` for non-products. */
  category?: string | null;
  /** App Store id when the product has a tracked companion app. Omitted otherwise. */
  appId?: string | null;
};

/** Options for `stocks.getGraph()`. */
export interface GetStockGraphOptions {
  /** Hops from the stock's own company node: `1` (default) or `2`. */
  depth?: 1 | 2;
  /** Maximum non-root nodes, 1 to 200 (default 75). The root is always included in addition. */
  cap?: number;
}

/** One node in a {@link StockGraph}. Every identifier in the graph is a `slug`. */
export interface GraphNode {
  /** Handle for this entity, the same one the metric and document endpoints take. */
  slug: string;
  displayName: string;
  /** `"COMPANY"`, `"PERSON"`, `"PRODUCT_OR_SERVICE"`, `"ORGANIZATION"`, `"PUBLISHER"`, `"TOPIC"`, ... */
  type: string;
  /** Product category, present only on PRODUCT_OR_SERVICE nodes when known. */
  category?: string;
}

/** One typed relationship in a {@link StockGraph}, between two node slugs. */
export interface GraphEdge {
  /** Slug of the node the relationship starts from. */
  source: string;
  /** Slug of the node the relationship points to. */
  target: string;
  /** Relationship type, e.g. `"LEADS"`, `"FOUNDED"`, `"PRODUCT_OF"`, `"VARIANT_OF"`, `"PEER"`. */
  type: string;
  /** `"DIRECTED"` (source to target) or `"BIDIRECTIONAL"` (for example peers). */
  direction: string;
  /**
   * Extra facts about the relationship, all values as strings. Keys depend on the edge
   * type, for example `role` and `since` on `LEADS`, `year` on `FOUNDED`. Empty when the
   * edge carries none.
   */
  properties: Record<string, string>;
}

/** A product family and the slugs of its member products. */
export interface GraphProductFamily {
  /** Parent product's slug, e.g. `"iPhone"`. Join to nodes[].slug for its displayName label. */
  family: string;
  /** Slugs of the products in the family. */
  members: string[];
}

/** Node slugs in a {@link StockGraph}, grouped by role relative to the stock. */
export interface GraphGroups {
  people: string[];
  products: string[];
  productFamilies: GraphProductFamily[];
  /** Peer companies. */
  peers: string[];
  organizations: string[];
  publishers: string[];
  topics: string[];
}

/** Size of a {@link StockGraph}. */
export interface GraphCounts {
  nodes: number;
  edges: number;
  /** Node count per node `type`, e.g. `{ PERSON: 6, PRODUCT_OR_SERVICE: 23 }`. */
  byType: Record<string, number>;
}

/**
 * The ontology graph around one stock, from `GET /api/v1/stocks/{ticker}/graph`:
 * the people, products, peers and other entities linked to the company, and the typed
 * relationships between them. Every identifier is a slug.
 */
export interface StockGraph {
  ticker: string;
  /** Slug of the stock's own company node, the graph's starting point. */
  root: string;
  /** Depth the graph was walked to (1 or 2). */
  depth: number;
  /** Node cap applied to this response. */
  cap: number;
  /** True when the cap cut the graph short. */
  truncated: boolean;
  /** Nodes left out because they carry no slug. */
  omitted: number;
  counts: GraphCounts;
  groups: GraphGroups;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** Per-source tone for a stock: where the conversation is, and how it leans. */
export interface SentimentSourceTone {
  /** "News", "Reddit", "X", "YouTube", "Substack". */
  source: string;
  /** "Bullish" | "Neutral" | "Bearish". */
  direction: string;
  /**
   * Whole-number percent of this stock's mentions, not a fraction. Each source's share is
   * rounded independently, so the array sums to about 100 rather than exactly 100: 101 is
   * common and is not a data error. Do not use the shares to reconstruct per-source counts.
   */
  mentionShare: number;
  /** Exact polarity in [-1, 1]. */
  value?: number;
}

/** A news story moving a stock's sentiment, with its own tone. */
export interface SentimentDriver {
  title: string;
  /** Tone of this driver in [-1, 1]. */
  tone: number;
}

export interface StockSentiment {
  ticker: string;
  companyName?: string;
  /** ISO date (YYYY-MM-DD) the data is current as of. */
  asOf?: string;
  /**
   * Today's SentiSense Score: a 0-centered composite of sentiment and mentions, unbounded.
   *
   * `null` until the day's first reading lands (mid-morning US Eastern, later at weekends): a
   * timing state meaning "no reading yet", never a Score of zero, since a measured 0 is served
   * as `0`. Do not coerce it to 0. For a figure that is always present, read the 30-day fields
   * (`sentisenseScoreAvg30d`, `scoreLabel`, `direction`).
   */
  sentisenseScore?: number | null;
  /** 30-day average Score, the stable regime figure. */
  sentisenseScoreAvg30d?: number;
  /**
   * True when today's scored bucket has fewer than 10 directional mentions (bullish plus
   * bearish), false at 10 or more. The Score is still served. Absent when the reading or its
   * sample metadata is unavailable.
   */
  sentisenseScoreThinSample?: boolean;
  /**
   * True when the rows behind the 30-day average hold fewer than 20 directional mentions,
   * false at 20 or more. Absent when sample metadata is unavailable.
   */
  sentisenseScoreAvg30dThinSample?: boolean;
  sentisenseScoreDelta30d?: number;
  /** Seven-band label of the 30-day average. */
  scoreLabel?: string;
  /** "Bullish" | "Neutral" | "Bearish", from the 30-day average. */
  direction?: string;
  /**
   * Same three bands, from today's read. `null` whenever `sentisenseScore` is, until the day's
   * first reading lands; `direction`, from the 30-day average, is the fallback.
   */
  latestDirection?: string | null;
  /** "UP" | "DOWN" | "FLAT". */
  trend?: string;
  /** Daily Score series. */
  scoreSparkline?: number[];
  /**
   * Mention volume of the latest New York daily bucket with data: today's once it lands,
   * otherwise an earlier day, which `narrative` and `faq` name. `null` when there is none.
   */
  mentions?: number | null;
  /** 30-day average mentions per day. */
  mentionsAvg30d?: number;
  /** Latest share of voice, as a fraction (0.021 = 2.1%). Note this is NOT the same unit as `mentionShare`. */
  socialDominance?: number;
  /** Per-source tone, loudest source first. */
  bySource?: SentimentSourceTone[];
  relatedTickers?: Array<{ ticker: string; name: string }>;
  drivers?: SentimentDriver[];
  /** Plain-language summary of why the Score sits where it does. */
  narrative?: string;
  faq?: Array<{ question: string; answer: string }>;
  [key: string]: unknown;
}

export interface ChartDataPoint {
  /** Unix timestamp in milliseconds. */
  timestamp?: number;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  /**
   * US-equity market session: "pre" (04:00–09:30 ET), "regular" (09:30–16:00 ET),
   * or "post" (16:00–20:00 ET). Populated for intraday timeframes (1D / 5D / 1W / 1M);
   * `null` for daily / weekly bars (3M and longer) that span whole sessions.
   */
  session?: "pre" | "regular" | "post" | null;
  /**
   * True when the bar is restated to the stock's current share count rather than served as it
   * printed at the time. Always true on this endpoint.
   *
   * A stock that has split since a bar was printed would otherwise show that bar on a different
   * basis from the current one, so both prices and volume are converted to current shares. The
   * practical consequence is on `volume`: for a stock with a large cumulative split factor, older
   * bars can report share counts many times the raw prints of the day, which is the restatement
   * and not an error. Prices through `5Y` are split-adjusted; `10Y` and `MAX` are split- and
   * dividend-adjusted.
   */
  adjusted?: boolean;
}

export interface ChartData {
  ticker: string;
  timeframe: string;
  data: ChartDataPoint[];
}

export interface MarketStatus {
  status: string;
  [key: string]: unknown;
}

/**
 * How one period's EPS was restated to the current share basis, on the rows that carry it.
 *
 * Reproduce the original figure by dividing the served value by `multiplier`.
 */
export interface EpsBasisRepair {
  /** Which EPS fields on the row were restated, in the order `epsBasic`, `epsDiluted`, `eps`. */
  fields: string[];
  /** Restated value divided by the value the provider reported: `0.25` for a 4-for-1 split. */
  multiplier: number;
  /**
   * Execution dates of the splits the provider had not applied to this row's EPS, newest first,
   * as `YYYY-MM-DD`.
   */
  splitExecutionDates: string[];
}

/**
 * One period of filed financial statement data from `stocks.getFundamentals()`.
 *
 * Every field the API sends is declared. One it adds later is in the object all the same: cast to
 * `Record<string, unknown>` to read it before this package declares it.
 */
export type Fundamentals = {
  ticker: string;
  companyName?: string | null;
  /** `"Q1"` to `"Q4"` on quarterly rows, `"FY"` on annual rows. */
  fiscalPeriod?: string | null;
  /** The company's own fiscal-year label, such as `"2026"`. */
  fiscalYear?: string | null;
  /** ISO date `"YYYY-MM-DD"`. */
  periodEndDate?: string | null;
  /** 3, 6 or 12. */
  periodMonths?: number | null;
  /** ISO date `"YYYY-MM-DD"`. */
  filingDate?: string | null;
  /**
   * The currency the filer reports in ("USD", "KRW", "EUR", ...). Statement figures are as
   * reported in this currency and are never converted to US dollars: foreign companies listed
   * as ADRs file in their home currency while their listed share price is in USD. Absent means
   * the currency is unknown, not implicitly USD. For non-USD filers the API serves `peRatio`,
   * `psRatio`, and `pbRatio` as `null` on purpose (a USD price over a home-currency per-share
   * figure is a unit mismatch); do not recompute them client-side.
   */
  reportedCurrency?: string;
  /** Net cash from operating activities, in the reporting currency (see `reportedCurrency`). */
  operatingCashFlow?: number | null;
  /** Net cash from investing activities, in the reporting currency. */
  investingCashFlow?: number | null;
  /** Net cash from financing activities, in the reporting currency. */
  financingCashFlow?: number | null;
  /**
   * Capital expenditure, in the reporting currency, signed as filed: normally NEGATIVE,
   * because it is an outflow. Take the absolute value before treating it as a magnitude.
   */
  capitalExpenditure?: number | null;
  /**
   * Free cash flow, in the reporting currency: `operatingCashFlow - Math.abs(capitalExpenditure)`.
   *
   * `null` rather than a guess when the period's capital expenditure is not available, so a
   * screen for positive free cash flow can never match on a fabricated number. Do not
   * substitute `operatingCashFlow + investingCashFlow`: investing cash flow also carries
   * marketable-securities and acquisition activity, which for a company holding a large
   * securities portfolio is wrong by billions and can flip the sign.
   */
  freeCashFlow?: number | null;
  /**
   * Basic earnings per share. Always the basic figure, on every data source, unlike `eps`,
   * whose basis depends on which source served the row.
   */
  epsBasic?: number | null;
  /** Diluted earnings per share. `null` when the provider reports no diluted figure. */
  epsDiluted?: number | null;
  /**
   * Present when this row's EPS was restated, and `null` on almost every row.
   *
   * Per-period EPS is served as the provider reports it, and is restated for a small list of
   * named issuers and nowhere else. A provider that restates a company's share counts for a
   * split but leaves some older rows' EPS on the pre-split basis produces rows that contradict
   * themselves; where that has been checked against the company's own filing, the EPS on the
   * affected rows is divided by the split ratio so it agrees with the share count beside it.
   * Share counts and net income are never changed.
   *
   * `null` means no EPS repair was applied to this row. It does NOT mean the row's EPS and share
   * count are known to be on the same basis: an unlisted issuer, a row whose figures did not
   * qualify, and a row whose split history could not be read all carry `null`.
   *
   * This marker describes per-period EPS only. The repair never changes `epsTTM` or the other
   * trailing-twelve-month figures, and the marker never describes a trailing adjustment: those are
   * assembled separately, and whether they carry a split adjustment of their own depends on which
   * source served them.
   */
  epsBasisRepair?: EpsBasisRepair | null;
  /**
   * The provider's bottom-line income line, which can differ from `netIncome` in size and in
   * sign. Published as the provider states it; it is not promised to reconcile with either EPS
   * field, and neither is `netIncome`.
   */
  bottomLineNetIncome?: number | null;
  /**
   * Basic weighted-average shares for the period. An average ACROSS the period, not a count at
   * period end, so it is not a correct input to a market capitalisation or a book value per
   * share. `null` when the provider reports none.
   */
  weightedAverageSharesBasic?: number | null;
  /**
   * Diluted weighted-average shares for the period. Same caveat as the basic count: it is an
   * average across the period, not a period-end count. `null` when the provider reports none.
   */
  weightedAverageSharesDiluted?: number | null;
  /**
   * SEC accession number (`0000000000-00-000000`) of the newest filing behind the period's
   * SEC-sourced lines. Present only when `lineSources` is.
   */
  sourceRef?: string;
  /** ISO date `"YYYY-MM-DD"` the `sourceRef` filing was filed. Present only when `lineSources` is. */
  secFiled?: string;
  /**
   * The statement lines read from the company's SEC filing, keyed by field name, for example
   * `lineSources.revenue`. A line not listed came from the data provider. Absent when no line
   * on the period is SEC-sourced. Where two sources disagree on a line, prefer the SEC-sourced
   * one. Lines read from the filing are served as filed, in whole units.
   */
  lineSources?: Record<string, FundamentalsLineSource>;
  revenue?: number | null;
  costOfRevenue?: number | null;
  grossProfit?: number | null;
  operatingIncome?: number | null;
  netIncome?: number | null;
  /** Earnings per share. Its basis depends on the source: read `epsBasic` or `epsDiluted` for a known one. */
  eps?: number | null;
  totalAssets?: number | null;
  totalLiabilities?: number | null;
  totalEquity?: number | null;
  currentAssets?: number | null;
  currentLiabilities?: number | null;
  cash?: number | null;
  debt?: number | null;
  longTermDebt?: number | null;
  /** Percent, like the two margins and the two returns below. */
  grossMargin?: number | null;
  operatingMargin?: number | null;
  netMargin?: number | null;
  roe?: number | null;
  roa?: number | null;
  currentRatio?: number | null;
  debtToEquity?: number | null;
  /** Trailing twelve months. This field and the ones below are `null` on every history row. */
  revenueTTM?: number | null;
  netIncomeTTM?: number | null;
  epsTTM?: number | null;
  quartersIncluded?: number | null;
  peRatio?: number | null;
  pbRatio?: number | null;
  psRatio?: number | null;
  marketCap?: number | null;
  currentPrice?: number | null;
  preIpoFiling?: Record<string, unknown> | null;
  /** When the period was read, epoch seconds. */
  fetchedAt?: number;
};

/** One statement line read from the company's SEC filing, as listed in {@link Fundamentals.lineSources}. */
export interface FundamentalsLineSource {
  /** Always `"SEC"`: only SEC-sourced lines are listed. */
  source: string;
  /** SEC accession number of the filing, `0000000000-00-000000`. */
  accession: string;
  /** ISO date `"YYYY-MM-DD"` the filing was filed. */
  filed: string;
}

/**
 * What `stocks.getFundamentalsHistory()` returns: up to 40 quarters or 20 years of periods,
 * newest first by `periodEndDate`.
 *
 * Each period is the object {@link Fundamentals} describes, with the trailing-twelve-month,
 * price-ratio and market fields (`revenueTTM`, `netIncomeTTM`, `epsTTM`, `quartersIncluded`,
 * `peRatio`, `pbRatio`, `psRatio`, `marketCap`, `currentPrice`) null on every row; those are
 * filled only by `getFundamentals()`.
 */
export interface FundamentalsHistory {
  /**
   * The canonical spelling of the security answered for: `BRK-A` and `BRKA` both return
   * `"BRK.A"`, and a recognised former ticker returns the current one.
   */
  ticker: string;
  /** `"quarterly"` or `"annual"`, as requested. */
  timeframe: string;
  /** Number of periods returned, below `limit` when fewer exist. */
  count: number;
  /**
   * A fixed explanation when `periods` is empty: a ticker with no statements (an unknown
   * symbol, an ETF, a very recent listing) resolves with `count: 0`, an empty `periods` and this
   * reason, not a `NotFoundError`. Read it only when `periods` is empty.
   */
  reason: string | null;
  /** Newest first. Two rows can share a `periodEndDate` when the provider republished a period. */
  periods: Fundamentals[];
}

/** Spacing of the points in a P/E history. */
export type FundamentalsPeInterval = "daily" | "weekly" | "quarterly" | "annual";

/** How far back a P/E history reaches, counted from the newest session. */
export type FundamentalsPeRange = "1Y" | "3Y" | "5Y" | "10Y" | "MAX";

/**
 * Options for `stocks.getFundamentalsPe()`: `interval`, and either `range` or a `from`/`to`
 * window, never both. Omitted, the API serves quarterly points over 5 years.
 */
export type GetFundamentalsPeOptions =
  | {
      /** `"quarterly"` (the API's default) puts one point on the first session after each filing. */
      interval?: FundamentalsPeInterval;
      /** `"5Y"` when omitted. Not combined with `from` or `to`. */
      range?: FundamentalsPeRange;
      from?: never;
      to?: never;
    }
  | {
      interval?: FundamentalsPeInterval;
      /** First history date, `"YYYY-MM-DD"`, inclusive. */
      from?: string;
      /** Last history date, `"YYYY-MM-DD"`, inclusive. */
      to?: string;
      range?: never;
    };

/**
 * The trailing P/E at the latest price, in {@link FundamentalsPe.trailing}: the price over
 * diluted GAAP EPS for the last twelve months.
 */
export interface FundamentalsPeTrailing {
  /** `"GAAP_DILUTED"`. */
  basis: string;
  /** `"TTM_QUARTERS_Q4_FROM_10K"`. */
  method: string;
  /** When the price is from, Unix milliseconds; `null` when the price is undated, as outside regular hours. */
  priceAsOf: number | null;
  /** Trailing twelve-month diluted EPS on today's share basis; `null` without a twelve-month window. */
  epsTTM: number | null;
  /** `null` when `notMeaningful` is true or `unavailableReason` is set. */
  peRatio: number | null;
  /** True when `epsTTM` is at or below zero, or the ratio would be above 1,000. */
  notMeaningful: boolean;
  /** Last day of the newest period in the window, `"YYYY-MM-DD"`. */
  periodEndDate: string | null;
  /** True when the window's fourth quarter is the annual report's EPS minus the first three quarters. */
  q4Derived: boolean;
  /** True when the company's next report after `periodEndDate` is past its filing deadline. */
  statementsOverdue: boolean;
  /** Why there is no figure, e.g. `"NO_STATEMENTS"` or `"NON_USD_STATEMENTS"`; `null` when there is one. */
  unavailableReason: string | null;
}

/** One fiscal year's consensus, in {@link FundamentalsPeForward.fy1} and `fy2`. */
export interface FundamentalsPeFiscalYear {
  /** Last day of the fiscal year, `"YYYY-MM-DD"`. */
  fiscalPeriodEnd: string;
  /** The analysts' mean EPS estimate for the year. */
  estimateMean: number;
  /** The year's weight in `epsNTM`; `null` when there is no `epsNTM`. */
  weight: number | null;
  /** The price over `estimateMean`; `null` when `notMeaningful` is true. */
  peRatio: number | null;
  notMeaningful: boolean;
}

/**
 * The forward P/E at the latest price, in {@link FundamentalsPe.forward}: the price over the
 * analysts' mean EPS estimate for the next twelve months (adjusted consensus, a different basis
 * from trailing). Its price is the one behind `trailing.priceAsOf`.
 */
export interface FundamentalsPeForward {
  /** `"ADJUSTED_CONSENSUS"`. */
  basis: string;
  /** `"NTM_FY1_FY2_TIME_WEIGHTED"`. */
  method: string;
  /** `"MEAN"`. */
  statistic: string;
  /** Mean EPS estimate for the next twelve months. */
  epsNTM: number | null;
  /** `null` when `notMeaningful` is true or `unavailableReason` is set. */
  peRatio: number | null;
  notMeaningful: boolean;
  /** The day the estimates were last refreshed, `"YYYY-MM-DD"`. */
  estimatesRefreshedOn: string | null;
  /** Why there is no figure, e.g. `"NO_ESTIMATES"` or `"STALE_ESTIMATES"`; `null` when there is one. */
  unavailableReason: string | null;
  /**
   * The current fiscal year, PRO. A free key gets it for the sample companies and no `fy1` key
   * for any other ticker. `null` when the year has no usable estimate.
   */
  fy1?: FundamentalsPeFiscalYear | null;
  /** The next fiscal year, PRO, served like `fy1`. */
  fy2?: FundamentalsPeFiscalYear | null;
}

/**
 * One point of a trailing P/E history, oldest first. The period fields are on quarterly and
 * annual points only, and `filingDate` is absent when the filing date is unknown.
 */
export interface FundamentalsPePoint {
  /** The session, `"YYYY-MM-DD"`. */
  date: string;
  /** Trailing EPS from the filings public before that session. */
  epsTTM: number | null;
  /** That session's split-adjusted close over `epsTTM`. */
  peRatio: number | null;
  notMeaningful: boolean;
  /** The period whose filing the point marks, in the labels of `getFundamentalsHistory()`. */
  fiscalYear?: string;
  fiscalPeriod?: string;
  /** That period's last day; joins `periodEndDate` in `getFundamentalsHistory()`. */
  periodEndDate?: string;
  filingDate?: string;
  q4Derived?: boolean;
}

/** The trailing P/E over time, in {@link FundamentalsPe.history}. */
export interface FundamentalsPeHistory {
  /** The `range` used; `null` when `from` or `to` was sent. */
  range: string | null;
  interval: string;
  /** `"CLOSE_SPLIT_ADJUSTED"`. */
  priceBasis: string;
  /** Date of the first point; `null` when there are none. */
  firstDate: string | null;
  /** Date of the last point; `null` when there are none. */
  lastDate: string | null;
  points: FundamentalsPePoint[];
}

/**
 * Price-to-earnings for one stock, from `stocks.getFundamentalsPe()`: the trailing and forward
 * P/E at the latest price and the trailing P/E over time. The response carries no prices. A
 * ticker with no statements (an ETF, a very recent listing) resolves with an `unavailableReason`
 * on each block and no points, not an error.
 */
export interface FundamentalsPe {
  ticker: string;
  /** The currency of the company's statements; P/E is computed for US-dollar statements only. */
  reportedCurrency: string | null;
  trailing: FundamentalsPeTrailing;
  forward: FundamentalsPeForward;
  history: FundamentalsPeHistory;
}

/**
 * Trailing-twelve-month snapshot from `stocks.getCurrentFundamentals()`: TTM ratios,
 * a different shape from the per-period statement data in {@link Fundamentals}.
 */
export interface TtmFundamentals {
  ticker: string;
  currentPrice?: number | null;
  peTTM?: number | null;
  psTTM?: number | null;
  epsTTM?: number | null;
  revenueTTM?: number | null;
  quartersIncluded?: number;
  /** False when there is not enough filed history to compute the TTM figures. */
  available?: boolean;
  /** Populated when `available` is false, explaining why. */
  reason?: string | null;
  [key: string]: unknown;
}

/** One fiscal period in {@link HistoricalRevenue.dataPoints}. */
export interface HistoricalRevenuePoint {
  fiscalPeriod: string | null;
  fiscalYear: string | null;
  /** Last day of the period, ISO date `"YYYY-MM-DD"`. */
  endDate: string | null;
  /** ISO date `"YYYY-MM-DD"` the period was filed. */
  filingDate: string | null;
  revenue: number | null;
  /** `null` for a period whose cost of revenue fails the consistency check. */
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  eps: number | null;
  /** The filer's reporting currency for the amounts. Absent when unknown, not implicitly USD. */
  reportedCurrency?: string;
}

/**
 * The income-statement series from `stocks.getHistoricalRevenue()`: revenue, gross profit,
 * operating income, net income and EPS per fiscal period, recent periods only (roughly the
 * last three to four years). For longer history use `stocks.getFundamentalsHistory()`.
 */
export interface HistoricalRevenue {
  ticker: string;
  /** `"quarterly"` or `"annual"`. */
  timeframe: string;
  /** Number of entries in `dataPoints`. */
  count: number;
  /** Set when there is no data: `dataPoints` is then empty. */
  reason: string | null;
  dataPoints: HistoricalRevenuePoint[];
}

export interface FundamentalsPeriod {
  fiscalPeriod: string;
  /** The company's own fiscal-year label, such as `"2026"`: text, as the API sends it. */
  fiscalYear: string;
}

/**
 * What `stocks.getFundamentalsPeriods()` returns: the periods are in `periods`, not at
 * the top level.
 */
export interface FundamentalsPeriodsResponse {
  ticker: string;
  periods: FundamentalsPeriod[];
  /** Populated when no periods are available, explaining why. */
  reason?: string | null;
}

/** One settlement-date reading in {@link ShortInterest}. */
export interface ShortInterestDataPoint {
  /** Shares sold short and not yet covered as of `settlementDate`. */
  shortInterest: number | null;
  /** `shortInterest` divided by `avgDailyVolume`: trading days to cover at average volume. */
  daysToCover: number | null;
  /** Average daily trading volume, in shares. */
  avgDailyVolume: number | null;
  /** ISO date `"YYYY-MM-DD"` of the settlement this reading is for. */
  settlementDate: string | null;
}

/**
 * Short interest history from `stocks.getShortInterest()`, newest first. An unknown
 * ticker returns an empty `dataPoints` array and `count: 0`, not an error.
 */
export interface ShortInterest {
  ticker: string;
  dataPoints: ShortInterestDataPoint[];
  /** Number of entries in `dataPoints`. */
  count: number;
  [key: string]: unknown;
}

/**
 * Free float from `stocks.getFloat()`. An unknown ticker returns every field other than
 * `ticker` as `null`, not an error.
 */
export interface FloatInfo {
  ticker: string;
  /**
   * Shares available to trade publicly. `0` means the symbol has no free float, as with
   * funds such as SPY or QQQ. Shares outstanding is not on this response; read it from
   * the fundamentals endpoints.
   */
  freeFloat: number | null;
  /** Free float as percentage points of shares outstanding: `92.1` means 92.1%. */
  freeFloatPercent: number | null;
  /**
   * Date the float figure is effective: `"YYYY-MM-DD"` or `"YYYY-MM-DD HH:mm:ss"`
   * depending on the data source, so parse it leniently.
   */
  effectiveDate: string | null;
  [key: string]: unknown;
}

/** One trading day in {@link ShortVolume}. */
export interface ShortVolumeDataPoint {
  /** Shares sold short that day on the reporting venues. */
  shortVolume: number | null;
  /** Total shares traded that day on the same reporting venues, not consolidated volume. */
  totalVolume: number | null;
  /** `shortVolume` as percentage points of `totalVolume`: `41.04` means 41.04%. */
  shortVolumeRatio: number | null;
  /** ISO date `"YYYY-MM-DD"` of the trading day. */
  date: string | null;
}

/**
 * Daily short volume from `stocks.getShortVolume()`, newest first. An unknown ticker
 * returns an empty `dataPoints` array and `count: 0`, not an error.
 */
export interface ShortVolume {
  ticker: string;
  dataPoints: ShortVolumeDataPoint[];
  /** Number of entries in `dataPoints`. */
  count: number;
  [key: string]: unknown;
}

/** Options for `stocks.getShortInterest()`. */
export interface GetShortInterestOptions {
  /** Settlement dates to return. Omitted, the API returns 24. */
  limit?: number;
}

/** Options for `stocks.getShortVolume()`. */
export interface GetShortVolumeOptions {
  /** Trading days to return. Omitted, the API returns 90. */
  limit?: number;
}

export interface MetricsBreakdown {
  [key: string]: unknown;
}

export interface AISummary {
  ticker: string;
  [key: string]: unknown;
}

// ── Stocks method options ───────────────────────────────────

export interface GetChartOptions {
  /**
   * Chart range. "MAX" returns the full available history (up to ~26 years) as monthly bars;
   * "10Y" and "5Y" return weekly bars.
   *
   * Price basis differs by range, so do not compare closes across two ranges without
   * checking this: "10Y" and "MAX" are split- and dividend-adjusted, while "5Y" and every
   * shorter range are split-adjusted only. A "5Y" weekly close equals the "1Y" daily close of
   * that week's last trading day; the "10Y" bar for the same week is lower by the dividends
   * paid since, and the gap widens the further back you read.
   *
   * "ALL" is a legacy alias of "5Y", retained so existing code keeps compiling.
   */
  timeframe?: "1D" | "5D" | "1W" | "1M" | "3M" | "6M" | "1Y" | "5Y" | "10Y" | "MAX" | "ALL";
}

export interface GetImagesOptions {
  forced?: boolean;
}

export interface GetDescriptionsOptions {
  forced?: boolean;
}

export interface GetSimilarOptions {
  limit?: number;
}

export interface GetStockEtfsOptions {
  /** Return at most this many rows. Omitted, 0 or negative returns every row. */
  limit?: number;
}

export interface GetAISummaryOptions {
  depth?: "basic" | "deep";
}

/** The window `stocks.getMetricsBreakdown()` covers. The API requires both ends. */
export interface GetMetricsBreakdownOptions {
  /** Epoch milliseconds. */
  startTime: number;
  /** Epoch milliseconds. */
  endTime: number;
}

export interface GetFundamentalsOptions {
  timeframe?: "quarterly" | "annual";
  fiscalPeriod?: string;
  fiscalYear?: number;
}

/** Options for `stocks.getFundamentalsHistory()`. */
export interface GetFundamentalsHistoryOptions {
  /** `"quarterly"` (the API's default) or `"annual"`. */
  timeframe?: "quarterly" | "annual";
  /**
   * Periods to return. The API defaults to 12 quarters or 10 years and clamps anything above
   * 40 quarters or 20 years to that cap.
   */
  limit?: number;
}

// ── Options Intelligence ────────────────────────────────────

/**
 * The open-interest follow-up for one contract, as carried by an aggregate's `unusualOi`
 * list: the same fields an unusual contract carries, keyed by symbol.
 */
export interface OptionsOiFollowUp {
  /** Exchange-style option symbol. */
  contract?: string;
  oiPrior?: number;
  oiNext?: number;
  oiChange?: number;
  /** Net open-interest change: opened, closed, mixed, pending, or unmatched. */
  oiConfirmation?: "opened" | "closed" | "mixed" | "pending" | "unmatched";
  /** Open-interest observation time in UTC epoch seconds. */
  oiObservedAt?: number;
  /** Which chain supplied the observed open interest. */
  oiVintage?: "prior_settle" | "settled" | "next_session";
}

/**
 * One session's aggregate options activity for a ticker.
 *
 * Every field is optional because the response omits anything it cannot compute rather than
 * sending a null, so check for presence rather than comparing against `null`. Ratio and
 * implied-volatility fields drop out first: `pcVol` is absent when call volume is zero.
 */
export interface OptionsAggregate {
  /** Session date, ISO calendar day `"YYYY-MM-DD"`. */
  date?: string;
  callVol?: number;
  putVol?: number;
  /** Call open interest going into this session, counted at the previous close. */
  callOi?: number;
  /** Put open interest going into this session, counted at the previous close. */
  putOi?: number;
  /** Put/call volume ratio. */
  pcVol?: number;
  /**
   * Put/call open-interest ratio, from the same open interest as `callOi` and `putOi`: going
   * into this session, counted at the previous close.
   */
  pcOi?: number;
  /** Volume-weighted implied volatility. */
  vwIv?: number;
  /**
   * At-the-money implied volatility, read on the listed expiry closest to 30 calendar days
   * out, with no interpolation to a constant 30-day maturity.
   */
  atmIv?: number;
  /**
   * `iv25p - iv25c`: positive means puts are bid up relative to calls. Read on the same listed
   * expiry as `atmIv`, the one closest to 30 calendar days out, with no interpolation.
   */
  skew25d?: number;
  /** Roughly 60-day and 90-day at-the-money implied volatility: the term structure. */
  atmIv60?: number;
  atmIv90?: number;
  /**
   * Raw 25-delta call and put implied volatilities, read on the listed expiry closest to 30
   * calendar days out, with no interpolation.
   */
  iv25c?: number;
  iv25p?: number;
  /**
   * Calibrated 90% expected move over 1 trading session, as a fraction of price, so `0.0407`
   * is 4.07%. `k * atmIv * Math.sqrt(h / 252)` with an empirical `k` (1.48 here) fit on
   * SentiSense's own stored option history. The 90% is a measured historical coverage rate,
   * not a guarantee, and the range carries no direction and no price target.
   */
  expectedMove1d?: number;
  /** The same calibrated 90% range over 5 trading sessions (`k` = 1.56). */
  expectedMove5d?: number;
  /** The same calibrated 90% range over 20 trading sessions (`k` = 1.56). */
  expectedMove20d?: number;
  /**
   * One-sigma expected move over 1 trading session, `atmIv * Math.sqrt(h / 252)`: the industry
   * convention, roughly 68% of moves, with no calibration applied.
   */
  expectedMove1s1d?: number;
  /** One-sigma expected move over 5 trading sessions. */
  expectedMove1s5d?: number;
  /** One-sigma expected move over 20 trading sessions. */
  expectedMove1s20d?: number;
  netDelta?: number;
  /**
   * Estimated premium activity: session volume times the closing mark times 100, summed in
   * USD. A valuation at the mark, not observed spending. A session completed from a secondary
   * feed is valued at each contract's last trade instead, and keeps those values unless a
   * complete primary chain arrives within the next four trading sessions.
   */
  notionalVol?: number;
  contracts?: number;
  /**
   * Largest unusual-contract premium this session; zero when none qualified. Valued at the
   * closing mark like `notionalVol`, so an estimate rather than money paid, and at the last
   * trade on a session completed from a secondary feed.
   */
  maxUnusualPremium?: number;
  /**
   * Premium of the session's highlight contract: the largest qualifying premium with an
   * expiry at least one day after the session. Zero when the session was evaluated and none
   * qualified; absent on sessions recorded before this rule existed.
   */
  maxUnusualPremiumEx0dte?: number;
  /**
   * Open-interest follow-up for the session's unusual contracts, plus its highlight contract
   * when that is not one of them. Absent until the follow-up has been read.
   */
  unusualOi?: OptionsOiFollowUp[];
}

/**
 * Percentile context for {@link OptionsAggregate}, against that ticker's own trailing
 * history rather than against other tickers.
 *
 * A percentile whose window holds too few observations is omitted while the baseline builds,
 * which is why a covered ticker can answer with readings and no percentiles.
 */
export interface OptionsContext {
  pcVolPctl1y?: number;
  pcVolPctl5y?: number;
  pcOiPctl1y?: number;
  /** Where today's at-the-money implied volatility sits in its own trailing year. */
  ivRank1y?: number;
  skewPctl1y?: number;
  /** Percentile of this session's largest unusual premium within its trailing year, 0-100. */
  unusualPremiumPctl1y?: number;
  observations1y?: number;
}

/** One open-interest concentration at a strike. */
export interface OptionsWall {
  strike?: number;
  oi?: number;
}

/** Open-interest wall structure for the dossier's expiry, up to three walls a side. */
export interface OptionsOiWalls {
  expiry?: string;
  maxPain?: number;
  callWalls?: OptionsWall[];
  putWalls?: OptionsWall[];
  /**
   * Call open interest summed across every strike of the expiry, when present. Omitted on
   * snapshots built before the field existed.
   */
  totalCallOi?: number;
  /**
   * Put open interest summed across every strike of the expiry, when present. Omitted on
   * snapshots built before the field existed.
   */
  totalPutOi?: number;
  /**
   * Call open interest at the `maxPain` strike, when present, even when that strike is not
   * one of the walls. `0` when no calls are open there; omitted on snapshots built before
   * the field existed.
   */
  maxPainCallOi?: number;
  /**
   * Put open interest at the `maxPain` strike, when present, even when that strike is not
   * one of the walls. `0` when no puts are open there; omitted on snapshots built before
   * the field existed.
   */
  maxPainPutOi?: number;
}

/** A contract whose session volume far exceeds its open interest: fresh positioning. */
export interface OptionsUnusualContract {
  /** Exchange-style option symbol, e.g. `"NVDA260821C00200000"`. */
  contract?: string;
  /** Side of the contract. Arrives lower case (`"call"` / `"put"`), so compare case-insensitively. */
  type?: string;
  strike?: number;
  expiry?: string;
  /** Days to expiry. */
  dte?: number;
  volume?: number;
  oi?: number;
  volOiRatio?: number;
  /**
   * Volume times the closing mark times 100: an estimate at the mark, not money paid. On a
   * session completed from a secondary feed it is valued at the contract's last trade instead.
   */
  premium?: number;
  oiPrior?: number;
  oiNext?: number;
  oiChange?: number;
  /** Net open-interest change: opened, closed, mixed, pending, or unmatched. */
  oiConfirmation?: "opened" | "closed" | "mixed" | "pending" | "unmatched";
  /** Open-interest observation time in UTC epoch seconds. */
  oiObservedAt?: number;
  /** Which chain supplied the observed open interest. */
  oiVintage?: "prior_settle" | "settled" | "next_session";
}

/**
 * A ticker's row on today's intraday options board, reduced to counts and the board's own
 * clock. It carries no contract symbol, strike, price or premium.
 *
 * The board is rebuilt every 15 minutes during the session from 15-minute delayed chains;
 * the contract-level board itself is in the SentiSense app, not the API.
 */
export interface OptionsIntradayFlow {
  /** Contracts on the ticker's row passing the unusual rule so far this session, up to 5. */
  unusualCount?: number;
  /** Earliest board cycle that flagged one of them, `"HH:mm ET"`. Absent when none. */
  firstSeenEt?: string;
  /** `firstSeenEt` as Unix epoch seconds. */
  firstSeenAt?: number;
  /**
   * Percentile (0-100) of the ticker's intraday highlight contract against its own history.
   * Present only for highlighted tickers, and absent while that history holds fewer than 60
   * sessions.
   */
  flowPctl1y?: number;
  /** The board's snapshot time, `"HH:mm ET"`. */
  asOfEt?: string;
  /**
   * The same instant as Unix epoch seconds. Unlike the dossier's own `asOf`, which is an ISO
   * date, this one is a timestamp.
   */
  asOf?: number;
  /** `true` while the board updates during the session, `false` once it has stopped. */
  live?: boolean;
  /** How far the board's chain data trails the market, in minutes. */
  delayMinutes?: number;
}

/**
 * Where the intraday options board lives and who can open it. Describes the board, not the
 * data: `apiData` is `false` because its rows are app-only.
 */
export interface OptionsIntradayBoardCapability {
  /** `true` when the app offers the board. */
  available?: boolean;
  /**
   * Who can open the board in the app: `"signed_in_pro"` (any signed-in PRO account) or
   * `"power_user"` (an early-access group). New values may appear.
   */
  access?: "signed_in_pro" | "power_user" | (string & {});
  /** `false`: the board's rows are app-only, and the API serves only the derived fields. */
  apiData?: boolean;
  /** The board's data delay, in minutes. */
  delayMinutes?: number;
  /** The Options page in the app. */
  url?: string;
}

/** Product capabilities that ride the options responses. */
export interface OptionsCapabilities {
  intradayBoard?: OptionsIntradayBoardCapability;
}

/**
 * The options dossier for one stock or ETF, from `client.stocks.getOptionsSummary()`.
 *
 * End of day, not live: it describes the latest completed session and refreshes the
 * following morning. The exception is the intraday session fields (`intradayFlow`,
 * `largePrintCount`, `largestPrintPctl`, `capabilities`), which are the same on every tier,
 * previews included, and are omitted when their source is absent: `intradayFlow` before the
 * day's first board or when the ticker has no row on it.
 *
 * A FREE key that has spent its monthly dossier allowance receives the headline preview
 * instead (`isPreview` true): `asOf`, `sentiment` and six flat readings, `ivRank1y`, `atmIv`,
 * `expectedMove1d`, `pcVol`, `pcVolPctl1y` and `maxPain`, with no `latest`, `context`,
 * `oiWalls` or `unusual`. On a full dossier the six flat fields are absent and the same
 * readings live in the nested objects.
 */
export interface OptionsSummary {
  /** Session the dossier describes, ISO calendar day. */
  asOf?: string;
  /**
   * Positioning lean for the session, roughly -1 to 1, negative for put-heavy.
   *
   * A number on the wire, not a label. Sampled across several tickers to confirm that,
   * because the field name reads like it could carry a word.
   */
  sentiment?: number;
  /** Today's aggregate. */
  latest?: OptionsAggregate;
  /** Percentiles of `latest` against this ticker's own history. */
  context?: OptionsContext;
  oiWalls?: OptionsOiWalls;
  /** Top contracts by premium. */
  unusual?: OptionsUnusualContract[];
  /** The ticker's row on today's intraday board. */
  intradayFlow?: OptionsIntradayFlow;
  /**
   * Large prints for the ticker (one contract's fills clustered into a single order after the
   * close) in the latest published prints session, up to 25; `0` when it has none.
   */
  largePrintCount?: number;
  /**
   * Highest percentile (0-100) among those prints, each print's premium against the ticker's
   * own trailing prints. Absent when none is scored.
   */
  largestPrintPctl?: number;
  /** Where the intraday board lives and who can open it. */
  capabilities?: OptionsCapabilities;
  /** DELISTED marks a frozen last dossier; absent for listed or pending symbols. */
  listingStatus?: "DELISTED";
  /** ISO day (YYYY-MM-DD) trading stopped; absent when the date is unknown. */
  delistedDate?: string;
  /** Headline preview only: `context.ivRank1y` on a full dossier. */
  ivRank1y?: number;
  /** Headline preview only: `latest.atmIv` on a full dossier. */
  atmIv?: number;
  /** Headline preview only: `latest.expectedMove1d` on a full dossier. */
  expectedMove1d?: number;
  /** Headline preview only: `latest.pcVol` on a full dossier. */
  pcVol?: number;
  /** Headline preview only: `context.pcVolPctl1y` on a full dossier. */
  pcVolPctl1y?: number;
  /** Headline preview only: `oiWalls.maxPain` on a full dossier. */
  maxPain?: number;
}

/** Trailing window for `client.stocks.getOptionsHistory()`. */
export type OptionsHistoryWindow = "1y" | "2y" | "5y";

export interface GetOptionsHistoryOptions {
  /**
   * Trailing window. Omitted, the API applies its own default of `"1y"`, and any
   * unrecognised value clamps to `"1y"` rather than erroring.
   *
   * `"5y"` means "everything stored", which is currently a little over two years, so
   * `"5y"` and `"2y"` can answer with nearly the same series. Read the window actually
   * served off `OptionsHistory.window` rather than assuming you got what you asked for:
   * a FREE key always receives `"1y"` whatever it requests.
   */
  window?: OptionsHistoryWindow;
}

/**
 * The daily-aggregate time series for one stock or ETF, from
 * `client.stocks.getOptionsHistory()`.
 *
 * **Unlike `getOptionsSummary`, this never answers with a null payload.** A ticker
 * outside the covered universe, an unknown symbol, and a covered ticker with nothing
 * stored yet all return this object with an empty `series`, so read the array's length
 * rather than null-checking the payload.
 */
export interface OptionsHistory {
  ticker?: string;
  /**
   * Window the server actually served, which is not always the one you asked for: an
   * unrecognised request clamps to `"1y"`, and so does any request on a FREE key.
   */
  window?: string;
  /** Ascending by date, oldest first. Same shape as the dossier's `latest` aggregate. */
  series?: OptionsAggregate[];
}

export interface GetOptionsIntradayHistoryOptions {
  /**
   * Trading session date, `"YYYY-MM-DD"` (Eastern). Omitted, the server serves the session
   * the intraday board ran most recently: today's once the first cycle lands at 09:45 ET, the
   * previous session before that. Read `OptionsIntradayHistory.session` for the date served.
   * A malformed or future date is rejected with HTTP 400, code `invalid_session`.
   */
  session?: string;
}

/**
 * One ticker's numbers at one cycle of the intraday options board: counts, a ratio, a
 * percentile and a ticker-level implied volatility, as the board showed them at `asOf`. It
 * carries no contract symbol, strike, price, premium, open interest or print size. Readings
 * the server cannot compute are omitted, never zero-filled.
 */
export interface OptionsIntradayPoint {
  /** The board's cycle number within the session, starting at 1. */
  cycle: number;
  /** The cycle's snapshot time, Unix epoch seconds. */
  asOf: number;
  /** The same moment as `"HH:mm ET"`. */
  asOfEt: string;
  /** Calls traded so far this session, across the chain. */
  callVol: number;
  /** Puts traded so far this session. */
  putVol: number;
  /** `putVol / callVol`. Absent when `callVol` is 0. */
  pcVol?: number;
  /**
   * Contracts passing the unusual rule so far this session, up to 5: the same count as
   * `intradayFlow.unusualCount` on the dossier.
   */
  unusualCount: number;
  /**
   * Percentile (0-100) of the ticker's largest qualifying unusual contract so far this
   * session (same-day expiries excluded) against its own trailing year. Absent when nothing
   * qualifies, and while that history holds fewer than 60 sessions.
   */
  maxPremiumPctl1y?: number;
  /**
   * At-the-money implied volatility as a fraction (`0.42` is 42%), read on the listed expiry
   * closest to 30 calendar days out. Closely related to the end-of-day `atmIv`, but the two
   * can differ on the same chain, so do not treat them as interchangeable. Absent when that
   * expiry has no usable contract.
   */
  atmIv?: number;
}

/**
 * One ticker's intraday options series for one session, from
 * `client.stocks.getOptionsIntradayHistory()`, oldest cycle first.
 *
 * The board is rebuilt every 15 minutes from 15-minute delayed chains, from 09:45 to 16:15 ET,
 * so a full session holds 27 cycles. A ticker appears only on the cycles where it was on the
 * board, so `series` can be shorter than `cycles` and the gaps show in each point's `cycle`
 * and `asOf`.
 *
 * **No data is an empty `series`, not a null payload.** A weekend, a holiday, a session from
 * before the history was kept, a ticker outside the board and an unknown symbol all answer
 * with this object and nothing in `series`. The payload is `null` only on a FREE key's
 * `PRO_REQUIRED` preview.
 */
export interface OptionsIntradayHistory {
  /** Canonical ticker. */
  ticker: string;
  /** The trading session served, ISO date (Eastern). */
  session: string;
  /**
   * `true` while that session's board is still updating (today, before the close); `false`
   * for a completed or past session.
   */
  live: boolean;
  /** How far the chain data behind each point trails the market, in minutes. */
  delayMinutes: number;
  /**
   * Number of stored cycles in the session. `series` has fewer points when the ticker was not
   * on the intraday board for some of them.
   */
  cycles: number;
  /**
   * Cycles of the session with no stored history, ascending: a cycle that published no board,
   * or one whose history was lost. This ticker's numbers at those cycles are unknown, not
   * zero. Omitted when there are none.
   */
  missingCycles?: number[];
  /** One point per cycle that carried this ticker, oldest first. */
  series: OptionsIntradayPoint[];
}

/**
 * One ticker's row on the market-wide options radar, from `client.options.getOverview()`.
 *
 * Every percentile here is against **that ticker's own trailing history**, never against
 * the rest of the board, so a row's `ivRank1y` says this name's implied volatility is high
 * for itself and says nothing about whether it is high next to another name's.
 *
 * A covered ticker whose baseline is still building (roughly 60 sessions, plus a liquidity
 * floor) carries its raw readings with the percentiles and `interestScore` omitted, so
 * absent scores mean "not enough history yet", not "nothing interesting".
 */
export interface OptionsOverviewRow {
  ticker?: string;
  /** Company name, or the fund name on an ETF row. Absent when unmapped. */
  name?: string;
  /**
   * Sector on a stock row. On an **ETF row this carries the fund's asset class**
   * (`"Equity"`, `"Bond"`, `"Commodity"`, ...) rather than a sector, so do not feed the two
   * boards' values into one sector breakdown.
   */
  sector?: string;
  /** Session this row describes, ISO calendar day. */
  asOf?: string;
  /** Options-implied positioning lean, roughly -1 to 1, negative for put-heavy. */
  sentiment?: number;
  /** Composite 0-100 blend of how extreme this row's readings are. Omitted while the baseline builds. */
  interestScore?: number;
  /** Put/call volume ratio for the session. */
  pcVol?: number;
  /** Percentile (0-100) of `pcVol` within this ticker's own trailing year. */
  pcVolPctl1y?: number;
  /**
   * At-the-money implied volatility as a fraction, so `0.42` is 42%, read on the listed expiry
   * closest to 30 calendar days out, with no interpolation to a constant 30-day maturity.
   */
  atmIv?: number;
  /** Where `atmIv` sits in this ticker's own trailing-year range, 0-100. */
  ivRank1y?: number;
  /**
   * `iv25p - iv25c`, on the same scale as the IVs: `0.03` is three IV points. Read on the same
   * listed expiry as `atmIv`, the one closest to 30 calendar days out, with no interpolation.
   */
  skew25d?: number;
  /** Percentile (0-100) of `skew25d` within this ticker's own trailing year. */
  skewPctl1y?: number;
  /**
   * Estimated premium activity this session: volume times the closing mark times 100, summed
   * in USD. A valuation at the mark, not observed spending; a session completed from a
   * secondary feed is valued at each contract's last trade instead.
   */
  notionalVol?: number;
  /** Signed change of `atmIv` against its ~20-session mean. Rank "biggest IV moves" by absolute value. */
  ivMove20?: number;
  /** Calibrated 90% expected move over 1 trading session, as a fraction of price. */
  expectedMove1d?: number;
  /** The same calibrated 90% range over 5 trading sessions. */
  expectedMove5d?: number;
  /** The same calibrated 90% range over 20 trading sessions. */
  expectedMove20d?: number;
  /** One-sigma expected move over 1 trading session: the industry convention, uncalibrated. */
  expectedMove1s1d?: number;
  /** One-sigma expected move over 5 trading sessions. */
  expectedMove1s5d?: number;
  /** One-sigma expected move over 20 trading sessions. */
  expectedMove1s20d?: number;
  /** Trailing-1y observation count, which is what drives the building-baseline state. */
  observations1y?: number;
  /** Unusually-active contracts this session. */
  unusualCount?: number;
  /** Largest volume/open-interest multiple among them. Absent when `unusualCount` is 0. */
  maxVolOiRatio?: number;
  /**
   * Largest premium among them, valued at the closing mark like `notionalVol` (at the last
   * trade on a session completed from a secondary feed). Absent when `unusualCount` is 0.
   */
  maxUnusualPremium?: number;
  /** Side of the single heaviest open-interest wall, `"call"` or `"put"`. */
  wallSide?: string;
  /** Strike of that wall. */
  wallStrike?: number;
  /** That wall's share of its own side's open interest, 0 to 1. */
  wallShare?: number;
}

/** One ticker's highest-premium unusual contract in the completed session. */
export interface OptionsHighlight {
  ticker?: string;
  contract?: string;
  type?: string;
  strike?: number;
  expiry?: string;
  dte?: number;
  volume?: number;
  oi?: number;
  volOiRatio?: number;
  /**
   * Volume times the closing mark times 100: an estimate at the mark, not money paid. On a
   * session completed from a secondary feed it is valued at the contract's last trade instead.
   */
  premium?: number;
  /** Percentile against this ticker's trailing-year largest daily unusual premiums, 0-100. */
  premiumPctl1y?: number;
  oiPrior?: number;
  oiNext?: number;
  oiChange?: number;
  oiConfirmation?: OptionsUnusualContract["oiConfirmation"];
  /** Open-interest observation time in UTC epoch seconds. */
  oiObservedAt?: number;
  oiVintage?: OptionsUnusualContract["oiVintage"];
  /** Completed session, ISO calendar day. */
  asOf?: string;
  /** UTC ISO timestamp when the build published this highlight. */
  publishedAt?: string;
  /** `completed` for an end-of-day session. */
  session?: string;
}

/**
 * The market-wide options radar, from `client.options.getOverview()`.
 *
 * **Two separately-ranked boards, never one.** `rows` is the covered stock universe and
 * `etfRows` is the covered ETF universe, each already sorted by `interestScore` descending
 * with unscored building-baseline rows last. Concatenating them produces a ranking that
 * means nothing, because every reading behind the score is a percentile of that ticker's
 * own past: an ETF's 90th percentile and a single stock's 90th percentile are measured
 * against different histories.
 *
 * The aggregates split the same way. `medianIvRank`, `marketPcVol`, `extremeCount` and
 * `coverageCount` describe the stock board only; the four `etf`-prefixed fields describe
 * the ETF board and are omitted entirely when a build has no ETF rows.
 *
 * End of day, not live: `asOf` is the latest completed session. The exception is
 * `intradayActiveCount`, `intradayRanking` and `capabilities`, which summarize today's
 * intraday board across stocks, are dated by `intradayAsOf` (epoch seconds) and
 * `intradayAsOfEt`, are the same on every tier, and are omitted before the day's first board.
 */
export interface OptionsOverview {
  /** Session the build describes, ISO calendar day. */
  asOf?: string;
  /** Median `ivRank1y` across the stock board. */
  medianIvRank?: number;
  /** Median put/call volume ratio across the stock board. */
  marketPcVol?: number;
  /** Stock rows reading as extreme today, out of `coverageCount`. */
  extremeCount?: number;
  /** Full size of the stock board, which stays the full number even on a truncated FREE response. */
  coverageCount?: number;
  /** The stock board, ranked. FREE keys receive the top 25; the envelope's `totalCount` carries the full size. */
  rows?: OptionsOverviewRow[];
  /**
   * The ETF board, ranked independently. FREE keys receive the top 25; `etfTotalCount` carries
   * the full size. Omitted entirely when a build has no ETF rows.
   */
  etfRows?: OptionsOverviewRow[];
  /** Stock session highlights, up to 3 for FREE keys and 10 for PRO. Omitted when empty. */
  highlights?: OptionsHighlight[];
  /** ETF session highlights, up to 3 for FREE keys and 10 for PRO. Omitted when empty. */
  etfHighlights?: OptionsHighlight[];
  /** Median `ivRank1y` across the ETF board. */
  etfMedianIvRank?: number;
  /** Median put/call volume ratio across the ETF board. */
  etfMarketPcVol?: number;
  /** ETF rows reading as extreme today, out of `etfCoverageCount`. */
  etfExtremeCount?: number;
  /** Full size of the ETF board, which stays the full number even on a truncated FREE response. */
  etfCoverageCount?: number;
  /** Full ETF board size on a FREE response, mirroring what the envelope's `totalCount` does for stocks. */
  etfTotalCount?: number;
  /** When this board was built, Unix epoch seconds (UTC). Pair it with `asOf`. */
  builtAt?: number;
  /**
   * The rule the stock `highlights` were chosen by, `"ex0dte-v1"`. Absent when that list was
   * built before the rule existed.
   */
  highlightPolicy?: string;
  /** The same for `etfHighlights`. */
  etfHighlightPolicy?: string;
  /** Stocks on today's intraday board with at least one unusual contract so far. Stock board only. */
  intradayActiveCount?: number;
  /** Up to 25 of those tickers, most unusual for their own history first. */
  intradayRanking?: string[];
  /**
   * Snapshot time of the intraday board `intradayActiveCount` and `intradayRanking` were read
   * from, Unix epoch seconds. Omitted with them.
   */
  intradayAsOf?: number;
  /** The same moment as `"HH:mm ET"`. Omitted with them. */
  intradayAsOfEt?: string;
  /** Where the intraday board lives and who can open it. */
  capabilities?: OptionsCapabilities;
}

// ── SentiSense Rating ───────────────────────────────────────
//
// The SentiSense Rating is an informational, relative rank: it places a stock against the
// other stocks rated on the same day, across seven dimensions. It is a research signal, not a
// recommendation, and it carries no directive meaning about any security. Methodology:
// https://sentisense.ai/methodology/#sentisense-rating

/** The seven dimensions the composite is blended from, by stable `key`. */
export type RatingDimensionKey =
  | "crowd"
  | "smart_money"
  | "options"
  | "analysts"
  | "fundamentals"
  | "earnings"
  | "technicals";

/**
 * Why a stock has no grade.
 *
 * `stale` means a row exists but the nightly has not written recently, which is an
 * operational gap rather than a coverage one. `not_rated_today` means no row and no refusal
 * on record: an ETF, a ticker outside the swept universe, or one that entered coverage after
 * the last run. The other two mean the run looked and declined to grade.
 */
export type RatingNotRatedReason =
  | "stale"
  | "not_rated_today"
  | "insufficient_dimensions"
  | "insufficient_coverage_weight";

/**
 * A risk condition evaluated against a rated stock. An active one deducts points from the
 * score, up to 12 apiece; `percentile` itself is never touched by them.
 */
export type RiskCondition =
  | "thin_coverage"
  | "weak_dimension"
  | "unprofitable"
  | "no_fundamentals"
  | "high_leverage"
  | "unseasoned_listing"
  | "small_market_cap"
  | "thin_liquidity"
  | "extended_price"
  | "insider_selling"
  | "institutional_outflow";

/**
 * One graded deduction applied to a rated stock's score.
 *
 * A condition is graded rather than binary, so `points` is the share of the 12-point
 * maximum this one actually cost. Only active conditions appear, and `penaltyPoints` is
 * the sum of these.
 */
export interface RiskAdjustment {
  /** Which condition, by the same key `riskConditions` reports. */
  condition: RiskCondition;
  /** Points deducted, to one decimal, up to 12 for a single condition. */
  points: number;
}

/**
 * One constituent leg behind a dimension's percentile.
 *
 * Only the smart-money dimension carries legs today; every other dimension omits the field
 * entirely, so an absent `subLegs` means "this dimension has no legs", never "the legs were
 * all zero".
 */
export interface RatingSubLeg {
  /** Stable snake_case identifier, e.g. `"inst_13f"`. */
  key: string;
  label: string;
  /** The leg's natural-scale reading. `null` when the leg had no data. */
  raw: number | null;
  /** `"%"` for a percentage, `"ratio"` for a scale-free balance. */
  unit: string;
}

/**
 * One of the seven dimensions the composite is blended from.
 *
 * **All seven always arrive, in a fixed order, whether or not they had data.** An absent
 * dimension is a full row with `present` false and a `null` percentile; the server never
 * drops it, precisely so a client cannot mistake a gap for a five-dimension rating. Read
 * `present` before reading `percentile`, and never substitute zero for a `null`: zero is the
 * bottom of the cross-section, absence is not a position on it.
 */
export interface RatingDimension {
  key: RatingDimensionKey;
  /** Display label, owned by the API so every surface agrees on the wording. */
  label: string;
  /** The dimension's cross-sectional rank, 0 to 100. `null` when absent. */
  percentile: number | null;
  /** The natural-scale reading behind the percentile, when the dimension has one. */
  raw: number | null;
  /** What `raw` means and in what unit, e.g. `"Operating margin, percent"`. */
  rawLabel: string | null;
  /** Whether this dimension had data for this stock. */
  present: boolean;
  /** Constituent legs, currently smart-money only. Absent on every other dimension. */
  subLegs?: RatingSubLeg[];
}

/**
 * One anomaly flag evaluated alongside the rating.
 *
 * Flags are informational and never move the composite. A flag the run could not evaluate is
 * absent from the list rather than reported inactive, so present-and-false and absent stay
 * distinguishable.
 */
export interface RatingFlag {
  /** Stable snake_case identifier, e.g. `"unusual_options_flow"`. */
  key: string;
  label: string;
  active: boolean;
}

/** The fields both rating shapes carry, graded or not. */
export interface RatingBase {
  ticker: string;
  /**
   * The stock's ontology id, e.g. `"kb-company-1"`. Addresses the metrics time series
   * without a second lookup.
   */
  kbEntityId: string;
  /** The New York calendar day this answer describes, `"YYYY-MM-DD"`. */
  asOf: string;
  /** Always all seven, in a fixed order, absent ones with `present` false. */
  dimensions: RatingDimension[];
  flags: RatingFlag[];
  /** The standard financial disclaimer. Display it alongside the grade. */
  disclaimer: string;
  /** The company the ticker resolved to. Absent when the ontology holds no name for it. */
  companyName?: string;
}

/**
 * A stock that has a grade for `asOf`.
 *
 * `score`, `bucketLetter`, `riskConditions`, `riskAdjustments` and `penaltyPoints` arrive
 * from the next API deploy onward and are optional here because a response served before
 * then omits them.
 */
export interface StockRating extends RatingBase {
  rated: true;
  /**
   * The headline number, 0 to 100 with one decimal, and the number `letter` is the band
   * of: `score = percentile - sum(riskAdjustments.map((a) => a.points))`, floored at 10
   * when fewer than five dimensions are available and at 0 otherwise. Absent on a
   * response served before this field shipped.
   */
  score?: number;
  /**
   * `"A"`, `"B"`, `"C"`, `"D"` or `"F"`: the band `score` falls in, at edges 90, 70, 30
   * and 10. Served as stored, so read it rather than deriving your own edges. Deriving
   * it from `percentile` disagrees with the API for every stock carrying a risk
   * condition.
   */
  letter: string;
  /**
   * The band `percentile` alone would fall in, so a difference from `letter` is exactly
   * what the risk conditions cost. Absent on a response served before this field
   * shipped.
   */
  bucketLetter?: string;
  /**
   * Rank of `composite` among the day's rated stocks, 0 to 100. This stays the true rank
   * of the blended signals: the risk conditions are subtracted from `score`, never here.
   */
  percentile: number;
  /** The weighted blend before ranking, in [-1, +1]. */
  composite: number;
  /**
   * Which risk conditions were active. An empty array means none were, and the field is
   * absent on a response served before it shipped.
   */
  riskConditions?: RiskCondition[];
  /**
   * The same conditions with the points each one actually cost, since a condition is
   * graded rather than binary and can cost anything up to 12. Absent on a response
   * served before this field shipped.
   */
  riskAdjustments?: RiskAdjustment[];
  /**
   * The sum of `riskAdjustments` points, to one decimal: how far `score` sits below
   * `percentile` before the floor applies. Absent on a response served before this field
   * shipped.
   */
  penaltyPoints?: number;
  /** How many stocks were rated that day: the rank's denominator. */
  ratedCount: number;
  /** The weights and floors in force when the row was written, e.g. `"2026.09-v1"`. */
  methodologyVersion: string;
}

/**
 * A stock with no grade for `asOf`. A normal 200, not an error: ETFs and tickers outside
 * the swept universe answer this way, and the composition still arrives so a card can render.
 */
export interface StockNotRated extends RatingBase {
  rated: false;
  /** Why there is no grade. */
  reason: RatingNotRatedReason;
  /** How many of the seven dimensions had data. */
  dimensionsPresent?: number;
  /** Which dimensions had data, by `key`. */
  presentDimensions: RatingDimensionKey[];
}

/**
 * The SentiSense Rating for one stock: where it ranks against the day's rated set.
 *
 * A discriminated union on `rated`, so `if (rating.rated)` narrows to the graded fields and
 * the `else` branch narrows to `reason`. Branch on that flag rather than testing a field for
 * `undefined`.
 *
 * The rating is a *relative* research signal, informational and educational only. It ranks a
 * stock against the others rated that day; it is not financial, investment or trading advice
 * and it is not a recommendation about any security. Carry `disclaimer` wherever you display
 * a grade. Methodology: https://sentisense.ai/methodology/#sentisense-rating
 */
export type StockRatingResponse = StockRating | StockNotRated;

// ── Documents & News ────────────────────────────────────────

export type DocumentSource = "news" | "reddit" | "x" | "substack" | "youtube";

/** Per-entity sentiment classification with resolved entity details. */
export interface SentimentEntry {
  ticker: string | null;
  name: string | null;
  entityId: string;
  entityType: string;
  sentiment: string;
}

/** Document object with sentiment metrics and metadata. */
export interface Document {
  id: string;
  url: string;
  source: "NEWS" | "REDDIT" | "X" | "SUBSTACK" | "YOUTUBE";
  /**
   * Publisher name for a news article, e.g. `"The Motley Fool"`. Null on social sources,
   * where the publisher is the platform already named in `source`, so fall back to
   * `source` for a label rather than printing an empty string.
   *
   * Typed optional so existing object literals keep compiling; the API sends the key on
   * every document row.
   */
  sourceName?: string | null;
  published: number;
  averageSentiment: number;
  reliability: number;
  sentiment: SentimentEntry[];
}

/** An entity a document search resolved to, in {@link DocumentSearchResponse}. */
export interface MatchedEntity {
  /** `"COMPANY"`, `"ETF"`, `"PERSON"`, `"PRODUCT"` and so on. */
  entityType: string;
  name: string | null;
  /** `null` for an entity with no listing of its own. */
  ticker: string | null;
  urlSlug: string | null;
}

/**
 * What the document-metrics endpoints return: `documents.getByTicker()`,
 * `getByTickerRange()`, `getByEntity()`, `search()` and `getBySource()` all resolve to
 * this. The rows are in `documents`, and this is NOT the {@link PreviewResponse}
 * envelope: there is no `isPreview` or `data`.
 */
export interface DocumentSearchResponse {
  documents: Document[];
  /**
   * The entities the query resolved to, empty when nothing matched. Sent by `search()` and
   * `getByEntity()` only.
   */
  matchedEntities?: MatchedEntity[];
  /** Total matching documents before any limit was applied. */
  totalCount: number;
  /** Source filter applied, or `"ALL"` when unfiltered. */
  source: string;
  startDate: string;
  endDate: string;
}

/** Story cluster with title, sentiment, and metrics. */
export interface StoryCluster {
  id: string;
  title: string;
  clusterSize: number;
  averageSentiment: number;
  /** Unix timestamp in seconds when the cluster was assembled by our pipeline. */
  clusteredAt: number;
  /**
   * How the story was authored: `"ORIGINAL"` for an editorially authored SentiSense
   * Original, `"AI"` for a pipeline-generated story. Optional because an older API
   * build omits it, in which case it is `undefined` rather than `"AI"`.
   */
  storySource?: "ORIGINAL" | "AI";
  /**
   * True while the story is still being revised as the event develops. Optional
   * because an older API build omits it, in which case it is `undefined` rather than
   * `false`: read that as "not known", not as "settled".
   */
  isLive?: boolean;
}

/**
 * One dated update on a live story, as served inside the story detail response's
 * `timeline` array (newest first, empty when a story has none).
 */
export interface StoryTimelineEntry {
  /** Publication time of this update, Unix milliseconds. */
  publishedAt: number;
  /**
   * `"INITIAL"`, `"UPDATE"` or `"CORRECTION"`. Left open: an unrecognised label is
   * served through rather than rejected, so branch on the three known values and let
   * anything else fall through to a neutral rendering.
   */
  updateType: "INITIAL" | "UPDATE" | "CORRECTION" | (string & {});
  /** The update text, markdown. */
  content: string;
}

/** One side of a story aspect's perspective. An empty side has empty text and `confidence` 0. */
export interface StoryPerspectiveView {
  hook: string;
  risksOrCatalysts: string[];
  conclusion: string;
  confidence: number;
}

/** One aspect of a story with its bull and bear views, in {@link StoryDetail.aspectPerspectives}. */
export interface StoryAspectPerspective {
  aspectName: string;
  aspectType: string;
  bullishView: StoryPerspectiveView;
  bearishView: StoryPerspectiveView;
}

/** One event class a story's classified headlines report, in {@link StoryDetail.eventTypes}. */
export interface StoryEventTypeShare {
  /** `EARNINGS`, `GUIDANCE`, `MA`, `DEAL`, `PRODUCT`, `LEGAL_REG`, `MGMT`, ... */
  type: string;
  /** Fraction of the story's classified headlines in this class. */
  share: number;
}

/** An entity related to a story, in {@link StoryDetail.relatedEntities}. */
export interface StoryRelatedEntity {
  entityId: string;
  name: string;
  /** `null` for an entity with no ticker. */
  ticker: string | null;
  type: string;
  isPrimary: boolean;
  /** `null` when the story holds no count for the entity. */
  frequency: number | null;
}

/**
 * The full detail of one story, from `documents.getStoryDetail()`: a flat object, not a
 * preview envelope.
 *
 * The text fields are AI-written markdown. `narrativeBody` cites its sources as `[docN]`,
 * which `citationLinks` maps to article URLs. `bullishView` and `bearishView` are `""` when
 * the sources hold no case on that side, never `null`.
 */
export interface StoryDetail {
  id: string;
  /** When the cluster was created, Unix milliseconds. */
  createdAt: number;
  /** Last content update, Unix milliseconds. */
  lastUpdatedAt: number | null;
  title: string;
  summarizedContent: string;
  narrativeBody: string;
  bullishView: string;
  bearishView: string;
  /** Empty when there are none. */
  aspectPerspectives: StoryAspectPerspective[];
  citationLinks: Record<string, string>;
  /** Aggregate sentiment, -1.0 to 1.0. */
  averageSentiment: number;
  momentumScore: number | null;
  aiConfidence: number | null;
  /** Number of source articles. */
  clusterSize: number;
  sourcesList: string[];
  primaryCategory: string | null;
  /**
   * The event the story is mostly about: the class with the largest share of its classified
   * headlines. Absent when no classified headline reports an event.
   */
  primaryEventType?: string;
  /**
   * Each event class the classified headlines report, largest share first. Empty when
   * headlines were classified and none reports an event; absent when none was classified.
   */
  eventTypes?: StoryEventTypeShare[];
  publishersList: string[];
  /** `null` when the story's publishers carry no reliability scores. */
  primaryPublisher: string | null;
  topPublishers: string[];
  /** Bare ticker symbols. */
  tickers: string[];
  /** Labels for display only; read symbols from `tickers`. */
  displayTickers: string[];
  primaryEntityNames: string[];
  relatedEntities: StoryRelatedEntity[];
  archived: boolean;
  totalDocuments: number;
  /** `"ORIGINAL"` for an editorially authored SentiSense Original, `"AI"` for a pipeline story. */
  storySource: "ORIGINAL" | "AI";
  /** True while the story is a developing one that we are actively updating. */
  isLive: boolean;
  /** Dated updates, newest first; empty when the story has none. */
  timeline: StoryTimelineEntry[];
}

export interface Story {
  cluster: StoryCluster;
  /** Human-formatted labels for display, e.g. `"Apple Inc (AAPL)"`. For display only; do not parse symbols out of these. Use `tickers` programmatically. */
  displayTickers: string[];
  /** Bare ticker symbols for programmatic use, e.g. `"AAPL"`. Use these to filter or look up stocks. */
  tickers: string[];
  primaryEntityNames: string[];
  impactScore: number;
  /** Unix timestamp in seconds when the story first broke. Null when the story has no representative document timestamp yet. */
  brokeAt: number | null;
}

// ── Documents method options ────────────────────────────────

export interface GetByTickerOptions {
  source?: DocumentSource;
  days?: number;
  hours?: number;
  limit?: number;
}

export interface GetByTickerRangeOptions {
  startDate: string;
  endDate: string;
  source?: DocumentSource;
  limit?: number;
}

export interface GetByEntityOptions {
  source?: DocumentSource;
  days?: number;
  hours?: number;
  limit?: number;
}

export interface SearchDocumentsOptions {
  source?: DocumentSource;
  days?: number;
  limit?: number;
}

export interface GetBySourceOptions {
  days?: number;
  hours?: number;
  limit?: number;
  /**
   * Result ordering. `latest` (default) returns newest first. `top` returns a
   * reliability-first ranking that surfaces recent content from high-authority
   * publishers ahead of low-authority floods.
   */
  sort?: "latest" | "top";
}

export interface GetStoriesOptions {
  /** Filter by stock ticker. With a ticker, the API caps each page at 20 stories. */
  ticker?: string;
  limit?: number;
  /**
   * Accepted by the endpoint but ignored, so it does not narrow the window. Use
   * `filterHours` for the look-back, and pass `days * 24` if you are thinking in days.
   */
  days?: number;
  offset?: number;
  /** Look-back window in hours, for example 48 for the last two days. */
  filterHours?: number;
}

export interface SearchStoriesOptions {
  /**
   * Free text, for example `fed decision` or `kb/company/1 guidance`. Explicit entity ids are
   * read first, then entities recognised in the text, then the remaining words as keywords that
   * must all appear in the story's own title or summary. A blank query is rejected with a 400.
   */
  query: string;
  /** Look-back window in days, 1 to 30, defaulting to 7. Stories older than 30 days are archived and not searchable. */
  days?: number;
  /** Maximum number of stories, defaulting to 20 and capped at 50. */
  limit?: number;
}

export interface GetStoriesByTickerOptions {
  limit?: number;
}

// ── Institutional Flows ─────────────────────────────────────

export interface Quarter {
  value: string;
  label: string;
  reportDate: string;
  /**
   * True while this quarter's 13F filing window is still open: through the effective SEC
   * filing deadline day in New York, which is 45 days after quarter end rolled past
   * weekends and federal holidays.
   *
   * Read it before you pick a quarter to query. The list leads with the current quarter, so
   * the newest entry is pending for six weeks of every quarter, and a holders request against
   * a pending quarter answers `200` with few rows or none: correct server behaviour, and
   * indistinguishable from "this stock has no institutional owners" unless you checked here
   * first. For a complete picture take the newest quarter with `pending` false.
   *
   * Typed optional so existing object literals keep compiling; the API sends the key on
   * every row.
   */
  pending?: boolean;
  /**
   * True from the New York calendar day after the effective SEC filing deadline. It does
   * not certify that every institution filed.
   *
   * Typed optional so existing object literals keep compiling; the API sends the key on
   * every row.
   */
  ownershipEligible?: boolean;
  /**
   * ISO date (New York calendar day) on which the quarter becomes eligible: the day after
   * the effective filing deadline.
   */
  ownershipEligibleAt?: string;
}

export interface InstitutionalFlow {
  ticker: string;
  companyName: string;
  totalSharesBought: number;
  totalSharesSold: number;
  netSharesChange: number;
  newPositions: number;
  increasedPositions: number;
  decreasedPositions: number;
  soldOutPositions: number;
  indexFundNetChange: number;
  hedgeFundNetChange: number;
  /** Net share change contributed by each remaining filer category this quarter. */
  activistNetChange: number;
  pensionNetChange: number;
  bankNetChange: number;
  insuranceNetChange: number;
  mutualFundNetChange: number;
  sovereignWealthNetChange: number;
  endowmentNetChange: number;
  conglomerateNetChange: number;
  activistActivity: boolean;
  reportDate: string;
  /**
   * Quarterly average closing price used to weight the dollar flow.
   * Null when no price is cached for this (quarter, ticker) yet.
   */
  avgClosePrice?: number | null;
  /**
   * Dollar-weighted net flow: `netSharesChange × avgClosePrice`. 0 when
   * `avgClosePrice` is missing, so fall back to displaying `netSharesChange`.
   */
  dollarFlowUsd: number;
}

export interface Holder {
  filerCik: string;
  filerName: string;
  filerCategory: string;
  shares: number;
  valueUsd: number;
  changeType: "NEW" | "INCREASED" | "DECREASED" | "SOLD_OUT" | "UNCHANGED";
  sharesChange: number;
  sharesChangePct: number;
  /**
   * URL slug for this filer, to pass straight to
   * `institutional.getInstitutionDetail()`. Null when the filer has no curated
   * institution page, so check it before building a link.
   *
   * Typed optional so existing object literals keep compiling; the API sends the key
   * on every holder row.
   */
  entitySlug?: string | null;
  /**
   * Number of SEC filer CIKs rolled up into this row, when the row aggregates a
   * multi-filer manager. Null for a single-CIK filer, which is the common case, so
   * read it as "1 or unknown" rather than zero.
   */
  cikCount?: number | null;
  /**
   * Whether this row's quarter-over-quarter change is backed by a complete comparison.
   * Only `AVAILABLE` supports a change claim for this holder; the legacy change fields
   * (`changeType`, `sharesChange`, `sharesChangePct`) can still be present under the other
   * statuses. Check it per row: a holder can be `AVAILABLE` while the response-level
   * {@link TickerHolders.comparisonStatus} summary reads incomplete.
   */
  comparisonStatus?: HolderComparisonStatus;
}

/**
 * Comparison status for quarter-over-quarter share changes, on the holders response and on
 * each holder row. Only `AVAILABLE` supports a change claim.
 */
export type HolderComparisonStatus =
  | "AVAILABLE"
  | "PRIOR_QUARTER_UNAVAILABLE"
  | "INCOMPLETE_INPUT"
  | "INCOMPLETE_FAMILY_COVERAGE"
  | "UNAVAILABLE"
  | (string & {});

/**
 * How `institutional.getHolders()` chose the quarter it answered.
 */
export interface OwnershipSelection {
  /** `EXPLICIT` when the request named a `reportDate`, `DEFAULT` when the server chose. */
  mode: "DEFAULT" | "EXPLICIT" | (string & {});
  /** `settled` once the quarter's filing deadline has passed, `filing` before that. */
  status: "settled" | "filing" | (string & {});
  /** Identifier of the quarter-selection rule, e.g. `"v2-sec-deadline-next-day"`. */
  policyVersion: string;
  /** The newest eligible quarter across the market (ISO date). */
  marketDefaultReportDate?: string;
  /**
   * True when this response is for an older quarter than `marketDefaultReportDate`. An
   * explicit `reportDate` is still the quarter you asked for.
   */
  isStaleForMarket: boolean;
}

/**
 * A newer quarter that is still filing for this ticker, reported beside the selected
 * quarter rather than mixed into its holder rows.
 */
export interface EarlyFilers {
  /** Quarter end of the filing quarter (ISO date). */
  reportDate: string;
  /** Always `filing`. */
  status: "filing" | (string & {});
  /** Holder families with a positive position in this ticker so far. */
  holderCount: number;
  /** Distinct filers that have reported for the newer quarter, market-wide. */
  distinctFilerCount: number;
  /** Distinct filers in the selected settled quarter, market-wide, as a baseline. */
  baselineFilerCount: number;
  /**
   * Share of this ticker's selected-quarter institutional value held by filers confirmed
   * to have filed for the newer quarter, including filers that have since exited the
   * ticker, as a percentage. Omitted when filing presence or the baseline value is
   * unavailable or does not reconcile.
   */
  coveragePct?: number;
}

/**
 * A well-known institution matched against the selected quarter's full roster. Free keys
 * receive identifiers only; PRO also receives the position and change fields.
 */
export interface NotableHolder {
  filerCik: string;
  filerName: string;
  /** URL slug for `institutional.getInstitutionDetail()`, or null when unmapped. */
  entitySlug?: string | null;
  /** PRO only. */
  shares?: number;
  /** PRO only. */
  valueUsd?: number;
  /** PRO only. */
  changeType?: "NEW" | "INCREASED" | "DECREASED" | "SOLD_OUT" | "UNCHANGED";
  /** PRO only. */
  sharesChange?: number;
  /** PRO only. Omitted on a `NEW` position, which has no prior-position baseline. */
  sharesChangePct?: number;
  /** PRO only. Only `AVAILABLE` supports a quarter-change claim for this holder. */
  comparisonStatus?: HolderComparisonStatus;
}

/**
 * A server-side shortlist of the quarter's significant position changes, so a caller
 * paging through thousands of rows does not have to fetch them all to find the movers.
 *
 * Scoped to the whole ticker, not to the page you asked for: the same values come back
 * whatever `limit` and `offset` you send. The server picks both the threshold behind
 * `count` and the ranking behind `top`, and neither is part of the API contract, so treat
 * this as a display aid and re-derive anything you need to sort or filter on from `holders`.
 */
export interface HolderNotableChanges {
  /** How many holders the server judged to have changed significantly this quarter. */
  count: number;
  /** The shortlist itself, already ranked. Same row shape as `holders`. */
  top: Holder[];
}

/**
 * Institutional ownership for one ticker: the `data` payload of
 * `institutional.getHolders()`, which returns `PreviewResponse<TickerHolders>`. The
 * holder rows are in `holders`, so read them as `result.data.holders` (two levels down),
 * alongside ticker-level totals like `holderCount`.
 */
export interface TickerHolders {
  /**
   * The security this roster is for, per share class, in SentiSense's spelling. 13F filings
   * report each share class under its own CUSIP, so `GOOG` is Alphabet's Class C roster and
   * `GOOGL` its Class A roster. It can differ from the ticker you requested: `BRKB` gives
   * `BRK.B`, and a recognized former ticker gives the company's current one. It is not the raw
   * 13F key the filings are recorded under. The rosters of two share classes are separate and must not be
   * added together as the issuer's holders.
   */
  ticker: string;
  companyName: string;
  /** The quarter actually served (ISO date). */
  reportDate: string;
  /** How the quarter was chosen, and whether it trails the market's newest eligible one. */
  selection?: OwnershipSelection;
  /**
   * `AVAILABLE` when `earlyFilers` is present, `NONE` when no newer filing quarter is
   * observed, `UNAVAILABLE` when that supplementary read failed. The selected quarter's
   * holders are served either way.
   */
  earlyFilersStatus?: "AVAILABLE" | "NONE" | "UNAVAILABLE" | (string & {});
  /** A newer quarter still filing for this ticker. Sent only when `earlyFilersStatus` is `AVAILABLE`. */
  earlyFilers?: EarlyFilers;
  totalInstitutionalShares: number;
  totalInstitutionalValue: number;
  /** Every institutional holder of this ticker for the quarter, ignoring any paging. */
  holderCount: number;
  holders: Holder[];
  /**
   * Rows actually returned in `holders`. Sent only when you passed `limit`, so use
   * `holders.length` if you need a count that is always there. On the last page it is
   * smaller than the `limit` you asked for, which is how you know to stop.
   */
  returnedCount?: number;
  /**
   * Row offset these `holders` start at, echoing the request. Sent only when you passed
   * `limit`; the unpaged response omits it rather than sending 0.
   */
  offset?: number;
  /**
   * Ticker-wide summary of the quarter's biggest position changes. Sent only when you
   * passed `limit`, since it exists to spare a paging caller a full scan.
   */
  notableChanges?: HolderNotableChanges;
  /**
   * Well-known institutions holding a positive position, matched against the selected
   * quarter's full roster rather than the returned page. Free keys get up to five names
   * and identifiers; it does not expand the `holders` preview. Omitted when the
   * full-roster lookup is unavailable; an empty array means a verified search found none.
   */
  notableHolders?: NotableHolder[];
  /** `full_roster` when `notableHolders` was checked against the quarter's full roster. */
  notableHoldersScope?: "full_roster" | (string & {});
  /**
   * The immediately preceding calendar quarter targeted for share-change comparisons (ISO
   * date). Can be present while `comparisonStatus` reads unavailable or incomplete.
   */
  comparisonReportDate?: string;
  /**
   * Conservative summary across the whole response. A holder can still carry valid
   * changes while this reads incomplete, so check each row's
   * {@link Holder.comparisonStatus}.
   */
  comparisonStatus?: HolderComparisonStatus;
}

/**
 * The response of `institutional.getHolders()`: the usual {@link PreviewResponse} envelope over
 * a {@link TickerHolders} payload, plus envelope fields saying how the ticker you passed was
 * resolved. Read the security answered for, for display and joins, at `data.ticker`.
 */
export interface HoldersResponse extends PreviewResponse<TickerHolders> {
  /** The ticker as you passed it, trimmed and upper-cased. */
  requestedTicker?: string;
  /**
   * How the ticker you passed resolved: `"exact"`; `"spelling"`, a separator variant (`BRKB`
   * for `BRK.B`); `"share_class"`, a separately listed class answered with its own roster
   * (`GOOG`, `BRK.A`); or `"rename"`, a former ticker answered as the company's current one.
   */
  resolution?: "exact" | "spelling" | "share_class" | "rename" | (string & {});
  /**
   * The raw 13F key: the symbol the quarter's filings are recorded under, such as `BRKB`, or a
   * renamed company's old ticker. It is a lookup key, not for display or joins.
   */
  storedTicker?: string;
}

/**
 * The flows payload inside the response envelope: `institutional.getFlows()` returns
 * `PreviewResponse<InstitutionalFlows>`, so read the flows as `result.data.inflows`.
 */
export interface InstitutionalFlows {
  inflows: InstitutionalFlow[];
  outflows: InstitutionalFlow[];
  /**
   * Quarter these flows are for (ISO date). Populated when `reportDate` is omitted from
   * the request so the caller knows which quarter the server defaulted to.
   */
  reportDate?: string;
  /**
   * True when `reportDate` is a still-open 13F filing window (within 45 days of quarter
   * end), so only early filers are represented and the flows are partial.
   */
  isPending?: boolean;
  /** Distinct 13F filers represented in this quarter. `null` unless `isPending`. */
  filerCount?: number | null;
  /**
   * Distinct filers in the latest fully-filed quarter, as a coverage baseline for a
   * pending quarter (e.g. `filerCount` 578 of `baselineFilerCount` 8789). `null`
   * unless `isPending`.
   */
  baselineFilerCount?: number | null;
}

export interface GetFlowsOptions {
  limit?: number;
}

/**
 * One issuer's convertible bonds as institutions reported them on Form 13F for a quarter: a row
 * of `institutional.getBondFlows()`. Positions are grouped by the issuer's equity ticker.
 */
export interface InstitutionalBondFlow {
  /** The equity ticker the issuer's bonds are grouped under, e.g. `"ABNB"`. */
  baseTicker: string;
  /** Company name; `null` when no name is on record for the issuer. */
  companyName: string | null;
  /** Institutional positions in this issuer's bonds. */
  positionCount: number;
  /** Total value of those positions, in US dollars. */
  totalValue: number;
  /** Net change in shares or units held, summed across the positions. */
  netSharesChange: number;
  /**
   * The bond notations held, as ONE comma-separated string on the wire, not an array: for
   * example `"ABNB 0 03/15/26, ABNB 0.5 06/15/27"`. Split it on `", "` for a list.
   */
  bondTickers: string;
  /** Hedge funds holding this issuer's bonds. */
  hedgeFundCount: number;
}

/**
 * One stock's call and put positions as institutions reported them on Form 13F for a quarter: a
 * row of `institutional.getOptionFlows()`.
 *
 * These are quarter-end 13F holdings, not options market activity: for options volume, open
 * interest and implied volatility, use `client.options` and `stocks.getOptionsSummary()`.
 */
export interface InstitutionalOptionFlow {
  /** Ticker of the stock the options are on. */
  ticker: string;
  /** Company name; `null` when no name is on record for the company. */
  companyName: string | null;
  /** Total value of the call option positions, in US dollars. */
  callValue: number;
  /** Total value of the put option positions, in US dollars. */
  putValue: number;
  /** Call option positions reported. */
  callPositions: number;
  /** Put option positions reported. */
  putPositions: number;
  /** Net change in call option shares, summed across the positions. */
  callNetChange: number;
  /** Net change in put option shares, summed across the positions. */
  putNetChange: number;
  /** Hedge funds holding options on this ticker. */
  hedgeFundCount: number;
}

/**
 * Paging and sort options for `institutional.getHolders`.
 *
 * `limit` is the switch for the whole set: sent on its own it pages, and it is also what
 * turns on `offset`, `sortBy`, `sortDir`, and the `returnedCount` / `offset` /
 * `notableChanges` fields on the response. Send any of the others without `limit` and the
 * server ignores them and returns the full unsorted list, silently, with a 200.
 */
export interface GetHoldersOptions {
  /**
   * Maximum holder rows to return. Must be >= 1; values above 1000 are capped
   * server-side. Omit to get the full, unbounded holder list.
   */
  limit?: number;
  /** Row offset to start from. Server default is 0. Requires `limit`. */
  offset?: number;
  /** Sort field. Server default is `"shares"`. Requires `limit`. */
  sortBy?: "shares" | "valueUsd" | "sharesChange" | "sharesChangePct";
  /** Sort direction. Server default is `"desc"`. Requires `limit`. */
  sortDir?: "asc" | "desc";
}

/** Options for `institutional.getHoldersHistory`. */
export interface GetHoldersHistoryOptions {
  /**
   * How many of the newest quarters to cover. Server default is 12; values above 20 are
   * capped server-side, and values below 1 are rejected with a 400.
   */
  quarters?: number;
}

/**
 * One quarter of a stock's 13F ownership history.
 *
 * `holderCount` and the share and value totals roll multi-filer managers up into one holder
 * the same way `institutional.getHolders()` does, so a settled quarter here agrees with that
 * quarter's holders response. The flow fields repeat the `institutional.getFlows()`
 * arithmetic for this one ticker.
 *
 * A quarter with `status` `"filing"` holds only the institutions that have filed so far, so
 * its counts and totals are partial.
 */
export interface HoldersHistoryQuarter {
  /** Quarter end, ISO date (`YYYY-MM-DD`). */
  reportDate: string;
  /** Quarter id in `YYYYQN` form, e.g. `"2026Q2"`. */
  value: string;
  /** Display label, e.g. `"Q2 2026"`. */
  label: string;
  /** `settled` once the quarter's filing deadline has passed, `filing` before. */
  status: "settled" | "filing" | (string & {});
  /** True while `status` is `filing`; same rule as {@link Quarter.pending}. */
  pending: boolean;
  /** Institutional holders, with multi-filer managers counted once. */
  holderCount: number;
  /** Shares held by all reporting institutions. */
  totalInstitutionalShares: number;
  /** Reported value of those shares, in US dollars. */
  totalInstitutionalValue: number;
  /**
   * The share class's shares outstanding as last filed on the day the quarter settles
   * (today, while it is still filing). Absent for ADRs and other unsupported security
   * types, when no dated per-class count exists, or when institutions report more than
   * 150% of it, which signals a unit mismatch.
   */
  sharesOutstanding?: number;
  /**
   * `totalInstitutionalShares` as a percent of `sharesOutstanding` (`84.94` means 84.94%).
   * Can pass 100 because lent shares are reported by both lender and buyer. Absent
   * whenever `sharesOutstanding` is.
   */
  institutionalOwnershipPct?: number;
  /** Shares bought minus shares sold over the quarter, summed across filers. */
  netSharesChange: number;
  /** Sum of share increases across filers that added or opened a position. */
  totalSharesBought: number;
  /**
   * Sum of share decreases across filers that trimmed or reported a zero position, as a
   * positive number.
   */
  totalSharesSold: number;
  /** Filer positions opened this quarter. */
  newPositions: number;
  /** Filer positions added to. */
  increasedPositions: number;
  /** Filer positions trimmed. */
  decreasedPositions: number;
  /**
   * Filers that reported this position at zero shares. A filer that leaves the position out
   * of its filing entirely is not counted here.
   */
  soldOutPositions: number;
  /** The quarter's average closing price, in US dollars. Absent when the quarter is unpriced. */
  avgClosePrice?: number | null;
  /**
   * `netSharesChange * avgClosePrice`, in US dollars. Absent when `avgClosePrice` is,
   * never a stand-in zero.
   */
  dollarFlowUsd?: number;
}

/**
 * A stock's 13F ownership by quarter, newest first: the `data` payload of
 * `institutional.getHoldersHistory()`, which returns `PreviewResponse<HoldersHistory>`.
 *
 * Quarters with no holdings for the security, such as those before it listed, are omitted,
 * so `quarters` can be shorter than the window you asked for and is empty for a ticker with
 * no 13F coverage.
 */
export interface HoldersHistory {
  /**
   * The security answered for, per share class, in SentiSense's spelling (`BRK.B`, `GOOG`).
   * 13F filings report each share class under its own CUSIP, so `GOOG` is Alphabet's Class C
   * and `GOOGL` its Class A. It can differ from the ticker you requested: `BRKB` gives `BRK.B`,
   * and a recognized former ticker gives the company's current one. It is not the raw 13F key the
   * filings are recorded under. The histories of two share classes are separate and must not be added
   * together as the issuer's holders.
   */
  ticker: string;
  quarters: HoldersHistoryQuarter[];
}

/**
 * One row of an institution detail's `holdings`.
 *
 * `priorValueUsd`, `priorPortfolioWeight` and `estimatedFlowUsd` are present only when the
 * detail's `comparisonStatus` is `AVAILABLE`.
 */
export interface InstitutionHolding {
  ticker?: string | null;
  companyName?: string | null;
  shares?: number;
  /** Position value in USD. */
  valueUsd?: number;
  /** `NEW`, `INCREASED`, `DECREASED`, `SOLD_OUT` or `UNCHANGED`. */
  changeType?: InstitutionChangeType | (string & {}) | null;
  sharesChange?: number;
  sharesChangePct?: number;
  /** Weight in the filer's portfolio, in percent. */
  portfolioWeight?: number;
  /** This ticker's value in the comparison filing; `0` for a `NEW` position. */
  priorValueUsd?: number;
  /** This ticker's weight in the comparison filing, in percent. */
  priorPortfolioWeight?: number;
  /**
   * Estimated dollars bought (positive) or sold (negative): an estimate from two quarter-end
   * snapshots, not a reported trade. Absent when the holding has no `changeType`.
   */
  estimatedFlowUsd?: number;
  [key: string]: unknown;
}

/**
 * Totals over every holding that matches a filtered institution detail request, not just the
 * returned page. `priorValueUsd` and `estimatedFlowUsd` are present only when the detail's
 * `comparisonStatus` is `AVAILABLE`.
 */
export interface InstitutionMatchTotals {
  count?: number;
  valueUsd?: number;
  priorValueUsd?: number;
  estimatedFlowUsd?: number;
}

/** Another 13F filer named on an institution detail, in `successor` and `predecessors`. */
export interface InstitutionFilerRef {
  filerCik?: string | null;
  displayName?: string | null;
  urlSlug?: string | null;
}

/**
 * One long put or call leg in an institution detail's `optionPositions`. One row per ticker
 * and side, so a filer holding both a put and a call on one underlying has two rows.
 * `valueUsd` is the notional exposure as disclosed, not premium paid, and is left out of
 * `totalValueUsd` and of every `portfolioWeight`.
 */
export interface InstitutionOptionPosition {
  /** The underlying's ticker. */
  ticker?: string;
  /** Issuer name as disclosed on the filing. */
  companyName?: string;
  /** `PUT` or `CALL`. */
  putCall?: "PUT" | "CALL" | (string & {});
  /** Notional exposure in USD. */
  valueUsd?: number;
  /** Underlying shares the contracts represent. */
  shares?: number;
  /** `NEW`, `INCREASED`, `DECREASED` or `UNCHANGED` vs the prior quarter's same leg. */
  changeType?: string;
  [key: string]: unknown;
}

/**
 * The `data` of `institutional.getInstitutionDetail()`: the filer's profile, summary
 * counts and current-quarter holdings.
 */
export interface InstitutionDetail {
  filerCik?: string | null;
  displayName?: string | null;
  urlSlug?: string | null;
  filerCategory?: string | null;
  /** Equity portfolio value in USD. */
  totalValueUsd?: number;
  /** Full row count, including synthetic SOLD_OUT rows. */
  holdingsCount?: number;
  /** Latest report's ISO calendar day (YYYY-MM-DD). */
  latestReportDate?: string | null;
  quartersTracked?: number;
  newPositions?: number;
  increasedPositions?: number;
  decreasedPositions?: number;
  soldOutPositions?: number;
  /**
   * `AVAILABLE` when the position counts and each holding's change fields compare with the
   * immediately preceding quarter; other values mean they are not a quarter-over-quarter
   * comparison.
   */
  comparisonStatus?: string | null;
  /** The preceding quarter used for changes (ISO date); absent when none applies. */
  comparisonReportDate?: string | null;
  /**
   * The filer that now reports this filer's 13F book (named on a 13F-NT). Absent otherwise.
   */
  successor?: InstitutionFilerRef;
  /** The filers whose books this filer took over. Absent when there are none. */
  predecessors?: InstitutionFilerRef[];
  multiCikRollup?: boolean | null;
  childCikCount?: number | null;
  childCiks?: string[] | null;
  holdings?: InstitutionHolding[] | null;
  /**
   * Long put and call legs disclosed on the same 13F, largest notional first. PRO only, and
   * absent when the filer disclosed no option legs.
   */
  optionPositions?: InstitutionOptionPosition[];
  returnedCount?: number;
  offset?: number;
  /** max(0, holdingsCount - soldOutPositions), for the full portfolio on every tier. */
  positionsHeld?: number;
  /** Equity value of the comparison filing. Present only when `comparisonStatus` is `AVAILABLE`. */
  priorTotalValueUsd?: number;
  /** Positions held in the comparison filing. Present only when `comparisonStatus` is `AVAILABLE`. */
  priorPositionsHeld?: number;
  /** Present only on a filtered page: totals over every matching holding, not just the page. */
  matchTotals?: InstitutionMatchTotals;
  [key: string]: unknown;
}

/** A holding's change type in an institution detail. */
export type InstitutionChangeType = "NEW" | "INCREASED" | "DECREASED" | "SOLD_OUT" | "UNCHANGED";

/**
 * A value for the `changeType` filter of `institutional.getInstitutionDetail`: any
 * {@link InstitutionChangeType}, or `"HELD"` (every position still held, whatever its change,
 * including holdings without a `changeType`). Values combine as a union. A holding's own
 * `changeType` never carries `"HELD"`.
 */
export type InstitutionChangeFilter = InstitutionChangeType | "HELD";

/**
 * Paging, sort and filter options for `institutional.getInstitutionDetail`.
 *
 * Every option here only takes effect together with `limit`; send one without it and the
 * server ignores it and returns the full holdings list. A free key ignores them all and gets
 * the top 10 holdings.
 */
export interface GetInstitutionDetailOptions {
  /** Page size, 1 to 1000. Omit for the full holdings list. */
  limit?: number;
  /** Start position within the sorted holdings. Server default is 0. */
  offset?: number;
  /**
   * Sort field. Server default is `"valueUsd"`. `valueChangeUsd` is `valueUsd - priorValueUsd`;
   * for `sharesChange`, `estimatedFlowUsd` and `priorValueUsd`, holdings without the field are
   * placed last in either direction.
   */
  sortBy?:
    | "valueUsd"
    | "shares"
    | "portfolioWeight"
    | "sharesChangePct"
    | "valueChangeUsd"
    | "sharesChange"
    | "estimatedFlowUsd"
    | "priorValueUsd";
  /** Sort direction. Server default is `"desc"`. */
  sortDir?: "asc" | "desc";
  /**
   * Keep only holdings matching these filters; values combine as a union. `"HELD"` keeps every
   * position still held, whatever its change, including holdings without a `changeType`.
   * An array is sent comma-joined.
   */
  changeType?: InstitutionChangeFilter | readonly InstitutionChangeFilter[];
  /** Case-insensitive match on ticker or company name, up to 100 characters. */
  q?: string;
  /** Keep holdings whose `portfolioWeight` or `priorPortfolioWeight` is at least this percent. */
  minWeight?: number;
}

/** Options for `institutional.getInstitutionHistory`. */
export interface GetInstitutionHistoryOptions {
  /**
   * How many of the newest filings to return. Server default is 12; values above 40 are
   * capped server-side, and values below 1 are rejected with a 400.
   */
  quarters?: number;
  /**
   * Up to 100 tickers; adds `positions` to the response. An array is sent comma-joined. A bad
   * symbol or more than 100 is rejected with a 400. Free keys receive positions only for the
   * institution's ten largest holdings; other tickers are left out.
   */
  tickers?: string | readonly string[];
}

/** One filing's holding of one ticker, from an institution's history. */
export interface InstitutionPositionPoint {
  /** Quarter end, ISO date (`YYYY-MM-DD`). */
  reportDate: string;
  shares: number;
  /** Position value in US dollars. */
  valueUsd: number;
}

/**
 * One filing of an institution's 13F book.
 *
 * Fields marked "AVAILABLE only" are absent unless `comparisonStatus` is `AVAILABLE`, meaning
 * the filing compares with the immediately preceding quarter. Absent, never zero: a zero would
 * claim the institution did not trade. The flow figures are estimates from two quarter-end
 * snapshots, not reported cash flow.
 */
export interface InstitutionHistoryQuarter {
  /** Quarter end, ISO date (`YYYY-MM-DD`). */
  reportDate: string;
  /** Quarter id in `YYYYQN` form, e.g. `"2026Q2"`. */
  value: string;
  /** Display label, e.g. `"Q2 2026"`. */
  label: string;
  /** `settled` once the quarter's filing deadline has passed, `filing` before. */
  status: "settled" | "filing" | (string & {});
  /** `AVAILABLE`, or one of the other values documented for the institution detail. */
  comparisonStatus: "AVAILABLE" | (string & {});
  /** The preceding quarter used for the comparison; absent when none applies. */
  comparisonReportDate?: string;
  /** Reported equity value of the filing, in US dollars. */
  totalValueUsd: number;
  /** Equity positions held. */
  positionsHeld: number;
  /** Share of `totalValueUsd` in the ten largest positions, in percent. */
  top10Pct: number;
  /** AVAILABLE only. Positions opened. */
  newPositions?: number;
  /** AVAILABLE only. Positions added to. */
  increasedPositions?: number;
  /** AVAILABLE only. Positions trimmed. */
  decreasedPositions?: number;
  /** AVAILABLE only. Positions exited. */
  soldOutPositions?: number;
  /** AVAILABLE only. Shares added (new and increased positions) valued at this filing's prices. */
  boughtUsd?: number;
  /** AVAILABLE only. Shares sold from positions still held, valued at this filing's prices. */
  trimmedUsd?: number;
  /** AVAILABLE only. Positions exited, at the previous filing's value. */
  exitedUsd?: number;
  /** AVAILABLE only. `boughtUsd - trimmedUsd - exitedUsd`. */
  netFlowUsd?: number;
  /**
   * AVAILABLE only. The change in `totalValueUsd` since the previous filing minus `netFlowUsd`:
   * the remainder after trading, mostly price moves. It also absorbs rounding, the different
   * price bases of exits (previous filing) and trades (this filing), and positions whose change
   * could not be restated.
   */
  priceEffectUsd?: number;
}

/**
 * An institution's 13F book filing by filing, newest first: the `data` payload of
 * `institutional.getInstitutionHistory()`, which returns `PreviewResponse<InstitutionHistory>`.
 */
export interface InstitutionHistory {
  filerCik: string;
  urlSlug: string;
  displayName: string;
  quarters: InstitutionHistoryQuarter[];
  /**
   * Present only when `tickers` was requested: each ticker maps to its filings, newest first.
   * A filing in which the institution did not hold the ticker is absent from its list.
   */
  positions?: Record<string, InstitutionPositionPoint[]>;
}

/** A single institution summary from the discovery list. */
export interface InstitutionSummary {
  /** SEC Central Index Key of the (rolled-up) institution. */
  cik: string;
  /** URL slug for routing to `getInstitutionDetail`. */
  urlSlug: string;
  displayName: string;
  /** Filer category, or null if unclassified. */
  filerCategory: string | null;
  /** Total AUM in USD for the quarter (rolled-up across the filer group). */
  totalValueUsd: number;
  /** Distinct equity tickers held this quarter (rolled-up, de-duped). */
  holdingsCount: number;
  /** True when this institution aggregates multiple related filer CIKs. */
  multiCikRollup: boolean;
  /** Number of subsidiary filers rolled up under this institution (0 when not a rollup). */
  childCikCount: number;
}

/** The `data` payload of the institution discovery list. */
export interface InstitutionList {
  /** Quarter of the AUM snapshot, e.g. `"2026Q1"`. */
  quarter: string;
  /** Total institutions matching the filters, before pagination. */
  totalCount: number;
  offset: number;
  limit: number;
  institutions: InstitutionSummary[];
}

type PreviewReason = "PRO_REQUIRED" | "LOGIN_REQUIRED" | (string & {});

/** Wire envelope for the discovery list (always full, never a preview). */
export interface InstitutionListResponse {
  isPreview: boolean;
  previewReason: PreviewReason | null;
  /** Sorted, distinct paths masked, omitted or shortened in a Free preview. Empty if nothing was withheld. */
  withheldFields?: string[];
  data: InstitutionList;
}

export interface ListInstitutionsOptions {
  /** Case-insensitive search by institution name or URL slug, up to 100 characters. */
  q?: string;
  /** Filer category filter (e.g. `"HEDGE_FUND"`). */
  category?: string;
  /** Minimum total AUM in USD (e.g. `10_000_000_000`). */
  minAumUsd?: number;
  /** Page size (default 50, max 200). */
  limit?: number;
  /** Pagination offset (default 0). */
  offset?: number;
  /** `"aumDesc"` (default), `"aumAsc"`, or `"nameAsc"`. */
  sort?: "aumDesc" | "aumAsc" | "nameAsc";
  /** AUM snapshot quarter as `YYYYQN` (e.g. `"2026Q1"`); defaults to latest. */
  quarter?: string;
}

// ── Insider Trading ──────────────────────────────────────────

export interface InsiderActivitySummary {
  ticker: string;
  companyName: string;
  tradeCount: number;
  insiderCount: number;
  totalShares: number;
  totalValue: number;
  latestDate: string;
  latestInsider: string;
  latestTitle: string;
}

export interface InsiderActivityResponse {
  buys: InsiderActivitySummary[];
  sells: InsiderActivitySummary[];
}

export interface InsiderTrade {
  ticker: string;
  companyName: string;
  insiderName: string;
  insiderTitle: string;
  insiderRelation: "OFFICER" | "DIRECTOR" | "TEN_PCT_OWNER" | "OTHER";
  officer: boolean;
  director: boolean;
  tenPctOwner: boolean;
  transactionDate: string;
  filedDate: string;
  transactionCode: string;
  transactionType: "BUY" | "SELL" | "EXERCISE" | "AWARD" | "GIFT" | "OTHER";
  securityTitle: string;
  /** The security the row was filed in when it is not the US listing `ticker` names (e.g. "Common Shares (2330.TW)"); null on the ordinary case, and when set `pricePerShare` is null because the filed price is per foreign ordinary share. */
  securityBasis?: string | null;
  sharesTransacted: number;
  pricePerShare: number | null;
  totalValue: number;
  sharesOwnedAfter: number | null;
  directOwnership: boolean;
  /** True only when the trade was under a confirmed Rule 10b5-1 pre-planned trading plan. */
  rule10b51: boolean;
  /** True when a plan bought the shares on the insider's behalf (code P). */
  isPlanPurchase?: boolean;
}

export interface ClusterBuy {
  ticker: string;
  companyName: string;
  insiderCount: number;
  tradeCount: number;
  totalShares: number;
  totalValue: number;
  firstBuyDate: string;
  lastBuyDate: string;
}

export interface GetInsiderOptions {
  /** Number of days to look back (1–365). Defaults to 90. */
  lookbackDays?: number;
}

/**
 * Options for `insider.getTrades`, which can cap its rows on top of the shared lookback window.
 *
 * Rows come newest first. Omitting `limit` returns every row in the window, exactly as before.
 */
export interface GetInsiderTradesOptions extends GetInsiderOptions {
  /**
   * Rows to return, newest first, from the same `lookbackDays` window. With it, `totalCount`
   * on the envelope is the number of rows in the whole window, on every tier including PRO.
   * Must be >= 1; the server rejects 0 or negative with HTTP 400 (`invalid_limit`) and caps
   * anything above 1000 at 1000. A free preview still shows at most 5 rows. Omit for every
   * row in the window.
   *
   * Needs the server release of the week of 2026-11-23; an older server ignores it and
   * returns every row.
   */
  limit?: number;
}

// ── Politicians Trading ─────────────────────────────────────

/**
 * Asset-type-specific detail on a congressional trade.
 *
 * `null` for plain `Stock`/`ETF` holdings. When present it is a discriminated
 * ("oneOf") shape keyed by `kind`. Today only options carry metadata; new asset
 * types slot in additively under their own `kind`. Only the fields relevant to
 * `kind` are present.
 */
export interface AssetMetadata {
  /** Discriminator; currently only `"OPTION"`. */
  kind: "OPTION";
  /** `"CALL"` or `"PUT"` (OPTION). */
  optionType?: "CALL" | "PUT";
  /** Strike in dollars (OPTION). */
  strikePrice?: number;
  /** Expiry as ISO `"YYYY-MM-DD"` (OPTION). */
  expirationDate?: string;
}

/** A congressional STOCK Act trade disclosure. */
export interface CongressTrade {
  politicianName: string;
  firstName: string;
  lastName: string;
  chamber: "SENATE" | "HOUSE";
  /**
   * Party affiliation, or `null` when the disclosure carries none. Nulls are uncommon but
   * real on the ticker-scoped feed, so build a label from what is present rather than
   * interpolating this directly.
   */
  party: string | null;
  /** Two-letter state, or `null` when the disclosure carries none. Same caveat as `party`. */
  state: string | null;
  bioguideId: string;
  imageUrl: string | null;
  ticker: string;
  assetDescription: string;
  assetType: "Stock" | "ETF" | "Stock Option";
  /**
   * Structured asset detail, or `null`/absent for plain stocks and ETFs.
   * For options carries optionType/strikePrice/expirationDate under `kind: "OPTION"`.
   */
  assetMetadata?: AssetMetadata | null;
  transactionType: "PURCHASE" | "SALE" | "EXCHANGE" | "OTHER";
  transactionDate: string;
  disclosureDate: string;
  disclosureDelayDays: number;
  /** Raw STOCK Act range (e.g., "$1,001 - $15,000"). */
  amountRange: string;
  amountMin: number;
  amountMax: number;
  owner: "Self" | "Spouse" | "Child" | "Joint";
  urlSlug: string;
  sentiSenseScore: number | null;
}

/** Summary statistics for a tracked politician. */
export interface PoliticianSummary {
  urlSlug: string;
  displayName: string;
  firstName: string;
  lastName: string;
  chamber: "SENATE" | "HOUSE";
  party: string;
  state: string;
  bioguideId: string;
  imageUrl: string | null;
  kbEntityId: string | null;
  totalTrades: number;
  purchaseCount: number;
  saleCount: number;
  latestTradeDate: string | null;
  sentiSenseScore: number | null;
  /**
   * True for a member who has left Congress. The members roster serves only sitting
   * members, so this reads true only on a member detail or directory response. Render
   * the tense accordingly ("Former Senator").
   */
  former: boolean;
  /** Year the member left Congress, e.g. `"2021"`. Null for a sitting member. */
  servedUntil: string | null;
}

/** One entry in the member discovery directory: identity and page slug, no trade data. */
export interface PoliticianDirectoryEntry {
  urlSlug: string;
  displayName: string;
  chamber: "SENATE" | "HOUSE";
  party: string;
  state: string;
  bioguideId: string;
  imageUrl: string | null;
  /** True for a member who has left Congress. */
  former: boolean;
  /** Year the member left Congress, e.g. `"2021"`. Null for a sitting member. */
  servedUntil: string | null;
}

/** The `data` payload of the member discovery directory. */
export interface PoliticianDirectory {
  /** Total members matching the filter, before pagination. */
  totalCount: number;
  members: PoliticianDirectoryEntry[];
}

/** Wire envelope for the directory (always full, never a preview). */
export interface PoliticianDirectoryResponse {
  isPreview: boolean;
  previewReason: PreviewReason | null;
  /** Sorted, distinct paths masked, omitted or shortened in a Free preview. Empty if nothing was withheld. */
  withheldFields?: string[];
  data: PoliticianDirectory;
}

export interface GetPoliticianDirectoryOptions {
  /** Case-insensitive filter across display name, state and slug. */
  q?: string;
  /** Page size (default 50, max 200). */
  limit?: number;
  /** Pagination offset (default 0). */
  offset?: number;
}

/** Detailed politician profile with recent trades and top tickers. */
export interface PoliticianDetail {
  profile: PoliticianSummary;
  recentTrades: CongressTrade[];
  topTickers: string[];
}

export interface GetPoliticiansOptions {
  /** Number of days to look back (1-365). Defaults to 90. */
  lookbackDays?: number;
}

/**
 * Options for `politicians.getActivity`, which pages on top of the shared lookback window.
 *
 * The market-wide feed is far longer than one response: a 90-day window is routinely well
 * over a thousand disclosures and the server returns 200 of them by default. Read
 * `totalCount` on the envelope to size the walk, then step through with `limit` and
 * `offset`. Omitting both keeps the original single 200-row request.
 */
export interface GetPoliticianActivityOptions extends GetPoliticiansOptions {
  /**
   * Rows to return. Must be >= 1; the server rejects 0 or negative with HTTP 400
   * (`invalid_limit`) and caps anything above 500 at 500. Omit for the default 200.
   */
  limit?: number;
  /**
   * Row offset to start from. Defaults to 0, and unlike the holders endpoint it works
   * without `limit`. An offset past the end returns an empty `data` array, not an error.
   */
  offset?: number;
}

/** Paging over one member's trade history on `getMember`. */
export interface GetPoliticianMemberOptions {
  /**
   * Trades to return. Must be >= 1; the server rejects 0 or negative with HTTP 400
   * (`invalid_limit`) and caps anything above 500 at 500. Omit for the default 200,
   * which covers a member's entire history for all but a dozen of them.
   */
  limit?: number;
  /**
   * Trade offset to start from. Defaults to 0. An offset past the end returns an
   * empty `recentTrades` array, not an error.
   */
  offset?: number;
}

/** Generic preview wrapper used by PRO-gated endpoints. */
// ── Calendar ────────────────────────────────────────────────

/** One calendar on `calendar.list()`. */
export interface CalendarListing {
  /** The calendar's type, e.g. `"earnings"`. */
  type: string;
  /** Its API path, e.g. `"/api/v1/calendar/earnings"`. */
  path: string;
  /** What the calendar holds, in one line. */
  description: string;
}

/** The calendars the API serves, returned by `calendar.list()`. */
export interface CalendarListResponse {
  calendars: CalendarListing[];
}

export interface EarningsEvent {
  ticker: string;
  companyName: string;
  /** Report date, ISO calendar day "YYYY-MM-DD". */
  earningsDate: string;
  /** Session timing. */
  earningsTime: "before_open" | "after_close" | "during_market" | "unknown";
  /**
   * Start of the earnings conference call as the company's own announcement states it: an ISO 8601
   * date-time with the UTC offset, e.g. "2026-11-19T10:00:00-05:00". It is an ISO string, not epoch
   * seconds (an exception to the usual timestamp convention). It can fall on the day after
   * `earningsDate` (a release after the close, a call the next morning). Null when the row is not
   * confirmed, the announcement gives no time, or the company holds no call. Never derived from
   * `earningsTime`.
   */
  callTime?: string | null;
  /**
   * The https link the company's announcement gives for the call's webcast; null when it gives
   * none. Some links need a free registration, and some go live only shortly before the call.
   * Filled only on confirmed rows.
   */
  webcastUrl?: string | null;
  /** Fiscal period label (e.g. "Q2 2026"), nullable. */
  fiscalQuarter: string | null;
  /** Whether the company has confirmed the date (vs. estimated/projected). */
  confirmed: boolean;
  /** Consensus EPS estimate, nullable. */
  estimatedEps: number | null;
  /** Consensus revenue estimate, nullable. */
  estimatedRevenue?: number | null;
  /** Reported EPS; null until the company reports. */
  actualEps?: number | null;
  /** Reported revenue; null until the company reports. */
  actualRevenue?: number | null;
  /** EPS surprise in percent, (actual - estimate) / abs(estimate) * 100; null if either side is missing or the estimate is 0. */
  epsSurprisePct?: number | null;
  /** Revenue surprise in percent, same formula as epsSurprisePct. */
  revenueSurprisePct?: number | null;
  /** Basis of actualEps against the company's filed GAAP EPS for the quarter; null until the company reports. */
  epsBasis?: "gaap" | "adjusted" | "unknown" | null;
}

export interface CalendarMeta {
  /** When the snapshot was generated, epoch seconds. */
  generatedAt: number | null;
  /** First day covered, ISO "YYYY-MM-DD". */
  windowStart: string | null;
  /** Last day covered, ISO "YYYY-MM-DD". */
  windowEnd: string | null;
  /** Number of events in this response. */
  count: number;
  /** Always "sentisense". */
  source: string;
}

export interface EarningsCalendarResponse {
  earnings: EarningsEvent[];
  metadata: CalendarMeta;
  /**
   * On a request with `ticker` only: the most recent qualifying report for that ticker on or
   * before today (US Eastern business date), independent of `earnings` and of the `week`,
   * `from`, `to`, `confirmed` and `time` filters. A row dated today qualifies only once
   * `actualEps` or `actualRevenue` is in. Free and PRO get the same row. Absent when no row
   * qualifies, when the lookup is briefly unavailable, and on market-wide requests. Reports stay
   * available while they remain in the calendar snapshot, about 90 days.
   */
  latestReported?: EarningsEvent;
}

export interface GetEarningsCalendarOptions {
  /** Filter to a single ticker. */
  ticker?: string;
  /**
   * Shorthand window, by the US Eastern date: "this" (the current Monday-to-Sunday week),
   * "next" (the seven days after it) or "last" (the seven days before it).
   */
  week?: "this" | "next" | "last";
  /** Inclusive lower date bound, ISO "YYYY-MM-DD". Overrides `week`. */
  from?: string;
  /** Inclusive upper date bound, ISO "YYYY-MM-DD". */
  to?: string;
  /**
   * Two-sided. `true` returns only company-confirmed dates, `false` returns only
   * the still-estimated ones. Omit it to get both.
   */
  confirmed?: boolean;
  /** Session filter. */
  time?: "before_open" | "after_close" | "during_market" | "unknown";
}

// ── Earnings analysis report ────────────────────────────────

/**
 * One KPI card on a reported quarter.
 *
 * `value` and `yoy` are display strings, already formatted (`"$109.4B"`,
 * `"+16% YoY"`), not numbers to compute with. `yoy` is absent when the quarter
 * carries no year-over-year comparison for that line, which is common on
 * call highlights.
 */
export interface EarningsKpiHighlight {
  label: string;
  value: string;
  yoy?: string;
}

/** A citation backing a reported quarter. */
export interface EarningsSource {
  title: string;
  url: string;
}

/**
 * One fiscal quarter of the earnings analysis report, from
 * `client.earnings.getSummaries()`.
 *
 * The wire shape depends on the caller's tier, so branch on the envelope's
 * `isPreview` rather than on field presence. `fiscalPeriod`, `reportDate`,
 * `headline`, `hasTranscript`, `generatedAt` and `source` arrive on both tiers.
 *
 * PRO adds the bodies: `summaryMd`, the full `kpiHighlights`, `guidance`,
 * `transcriptSummaryMd`, `transcriptHighlights`, `transcriptGeneratedAt` and
 * `sources`.
 *
 * The FREE preview replaces those bodies with shape: up to two `kpiHighlights`
 * cards (without `yoy`) plus `kpiHighlightCount`, the section titles in
 * `summaryTopics` and `transcriptTopics`, and `hasGuidance` with
 * `guidanceDirection` in place of the guidance language. It never carries a
 * body, a KPI history, or a guidance figure.
 *
 * Absence is explicit: a quarter with no call summary sets `hasTranscript` to
 * `false` rather than dropping the concept, so a client can say "no call
 * summary yet" instead of rendering nothing.
 */
export interface EarningsQuarter {
  /** Display fiscal period, e.g. `"Q2 FY2026"`. */
  fiscalPeriod: string;
  /** Date the results were reported, ISO calendar day `"YYYY-MM-DD"`. */
  reportDate: string;
  /** One-line editorial summary of the quarter. */
  headline: string;
  /** True when a summary of the earnings call exists for this quarter. */
  hasTranscript: boolean;
  /** When the quarter summary was generated, epoch seconds. */
  generatedAt: number;
  /** Provenance of the quarter summary. */
  source: "press_release" | "transcript";

  /** PRO: markdown body summarizing the reported results. */
  summaryMd?: string;
  /** PRO carries the full set; a preview carries up to two cards without `yoy`. */
  kpiHighlights?: EarningsKpiHighlight[];
  /** PRO: forward-guidance language as reported. Absent when the quarter carries none. */
  guidance?: string;
  /** PRO: markdown body summarizing the call. Absent when `hasTranscript` is false. */
  transcriptSummaryMd?: string;
  /** PRO: call-specific highlights. Absent when there is no call summary. */
  transcriptHighlights?: EarningsKpiHighlight[];
  /** PRO: when the call summary was generated, epoch seconds. Can post-date `generatedAt`. */
  transcriptGeneratedAt?: number;
  /** PRO: citations backing the quarter. */
  sources?: EarningsSource[];

  /** Preview: how many KPI cards the full quarter carries. */
  kpiHighlightCount?: number;
  /** Preview: section titles of the summary, never body text. */
  summaryTopics?: string[];
  /** Preview: section titles of the call summary, never body text. */
  transcriptTopics?: string[];
  /** Preview: whether the quarter carries guidance at all. */
  hasGuidance?: boolean;
  /** Preview: the direction only, in place of the guidance language. */
  guidanceDirection?: "RAISED" | "CUT" | "HELD" | "MIXED" | null;
}

/** One company that reported inside the recent window. */
export interface RecentEarningsEntry {
  ticker: string;
  /** Display fiscal period, e.g. `"Q2 FY2026"`. */
  fiscalPeriod: string;
  /** Date the results were reported, ISO calendar day `"YYYY-MM-DD"`. */
  reportDate: string;
  headline: string;
  /** True when a summary of the earnings call exists for this quarter. */
  hasTranscriptSummary: boolean;
  /** Latest content written for this quarter, epoch seconds. */
  generatedAt: number;
}

/** One measured session move following an earnings announcement. */
export interface EarningsReaction {
  /** Date the results were announced, ISO calendar day `"YYYY-MM-DD"`. */
  reportDate: string;
  /** Always present. `null` means the reacting session was inferred. */
  timing: "AMC" | "BMO" | null;
  /**
   * Close immediately before the reaction session. The three prices are absent or `null` for an
   * account without market prices.
   */
  priorClose?: number | null;
  /** Close of the reaction session. */
  nextClose?: number | null;
  /** Signed percent change from `priorClose` to `nextClose`. */
  movePct?: number | null;
}

/** Up to twelve measured earnings reactions for one ticker, newest first. */
export interface EarningsReactionsResponse {
  ticker: string;
  /** Date the response was produced, ISO calendar day `"YYYY-MM-DD"`. */
  asOf: string;
  reactions: EarningsReaction[];
}

/** Calendar span covered by an earnings-statistics block. */
export interface EarningsStatisticsWindow {
  /** Stable cache key for this span. */
  key: string;
  kind: string;
  /** Inclusive first day, ISO `"YYYY-MM-DD"`. */
  startDate: string;
  /** Inclusive last day, ISO `"YYYY-MM-DD"`. */
  endDate: string;
}

/** Counts, rates, and measured moves for one earnings outcome. */
export interface EarningsOutcomeStatistics {
  count: number;
  /** `count` divided by all classified events; `null` when the denominator is zero. */
  rate: number | null;
  withReaction: number;
  /**
   * Reactions that fell, rose or were flat. Absent or `null` when the group is one company and the
   * account has no market prices.
   */
  fell?: number | null;
  rose?: number | null;
  flat?: number | null;
  /** `fell` divided by `withReaction`; absent or `null` when there is no reaction to divide by. */
  fellRate?: number | null;
  /** Mean signed session move as a percent, or `null` when no move is available. */
  averageMovePct?: number | null;
}

/** Trailing comparison span for an earnings-statistics window. */
export interface EarningsStatisticsBaseline {
  window: EarningsStatisticsWindow;
  classifiedEvents: number;
  completedReactions: number;
  distinctTickers: number;
  beatRate: number | null;
  beatsFellRate: number | null;
  coverageRatio: number | null;
  sufficientData: boolean;
}

/** Signed differences from the trailing baseline. */
export interface EarningsStatisticsDeviation {
  beatRate: number | null;
  beatsFellRate?: number | null;
  beatRateIsMaterial: boolean;
  /** Absent or `null` when `beatsFellRate` is. */
  beatsFellRateIsMaterial?: boolean | null;
}

/** Publication and materiality thresholds used for the statistics. */
export interface EarningsStatisticsThresholds {
  minClassifiedEvents: number;
  minCoverageRatio: number;
  baselineWeeks: number;
  beatRateDeviation: number;
  reactionDivergence: number;
}

/** Market-wide earnings outcomes and their realized price reactions. */
export interface EarningsStatistics {
  calculationVersion: string;
  /** When the figures were computed, epoch seconds. */
  asOf: number;
  window: EarningsStatisticsWindow;
  eventsInWindow: number;
  classifiedEvents: number;
  unclassifiedEvents: number;
  distinctTickers: number;
  completedReactions: number;
  pendingReactions: number;
  /** Completed reactions divided by classified events. */
  coverageRatio: number | null;
  sufficientData: boolean;
  /** Absent when `sufficientData` is true. */
  insufficientDataReason?: "SAMPLE_BELOW_FLOOR" | "COVERAGE_BELOW_FLOOR";
  beat: EarningsOutcomeStatistics;
  miss: EarningsOutcomeStatistics;
  inline: EarningsOutcomeStatistics;
  /** Mean signed session move as a percent, or `null` when no move is available. */
  averageMovePct?: number | null;
  /** Absent on `trailing_52w` and `all_time`. */
  baseline?: EarningsStatisticsBaseline;
  /** Absent when there is no baseline. */
  deviation?: EarningsStatisticsDeviation;
  thresholds: EarningsStatisticsThresholds;
}

/** One recently reported company in the earnings ranking. */
export interface RankedReportedEarnings {
  ticker: string;
  /** ISO calendar day `"YYYY-MM-DD"`. */
  reportDate: string;
  fiscalPeriod?: string;
  headline?: string;
  hasTranscriptSummary?: boolean;
  estimateEps?: number;
  actualEps?: number;
  /**
   * Signed percent. Omitted when either EPS figure is missing, the estimate is zero, or
   * `surpriseFlag` is present.
   */
  surprisePct?: number;
  /**
   * Why `surprisePct` is withheld: `"SIGN_FLIP"` when the estimate and the reported EPS sit on
   * opposite sides of zero, `"OUTSIZED"` when the surprise exceeds 100% of the absolute estimate
   * or the estimate is zero. Both nearly always mean the two figures are not on one basis.
   * `estimateEps`, `actualEps` and `outcome` are still served. Absent otherwise.
   */
  surpriseFlag?: "SIGN_FLIP" | "OUTSIZED" | (string & {});
  outcome: "BEAT" | "MISS" | "INLINE" | "UNCLASSIFIED";
  /** Signed percent of the reacting session. */
  movePct?: number | null;
  reactionPending?: boolean;
  /** Signed percent, present only while the reacting session is trading. */
  liveReactionPct?: number | null;
  /**
   * The extended-hours move in signed percent, against the report day's regular close. Present
   * from 16:00 ET on the report date until the reacting session opens at 09:30 ET (across the
   * weekend for a Friday report), for a company whose calendar entry says it reports after the
   * close, and only while `movePct` and `liveReactionPct` are both absent; `reactionPending` stays
   * true alongside it. Once pre-market trading has begun on the reacting morning it can carry the
   * pre-market move, against the same close. Omitted otherwise. Read it as the extended-hours move,
   * not as the reaction: `movePct`, which replaces it, covers a different interval.
   */
  afterHoursReactionPct?: number | null;
  awaitingConsensus?: boolean;
  /** US dollars. */
  marketCap?: number;
  /** 7-day average SentiSense Score. Signed and unbounded. */
  sentisenseScore7d?: number;
  /** 7-day average Score minus the 30-day average, in signed score units. Positive means strengthening. */
  scoreChange7d?: number;
  /** Ranking importance from 0 to 1. Absent or `null` for an account without market prices. */
  importance?: number | null;
}

/** One upcoming company in the earnings ranking. */
export interface RankedUpcomingEarnings {
  ticker: string;
  /** Omitted when the calendar entry carries no company name. */
  companyName?: string;
  /** ISO calendar day `"YYYY-MM-DD"`. */
  earningsDate: string;
  /**
   * Omitted when no timing value is available, which is different from the explicit
   * `"unknown"`.
   */
  earningsTime?: "before_open" | "after_close" | "during_market" | "unknown";
  confirmed: boolean;
  estimatedEps?: number;
  /** US dollars. */
  marketCap?: number;
  /** 7-day average SentiSense Score. Signed and unbounded. */
  sentisenseScore7d?: number;
  /** 7-day average Score minus the 30-day average, in signed score units. Positive means strengthening. */
  scoreChange7d?: number;
  /** Ranking importance from 0 to 1. */
  importance: number;
}

/** A ranked earnings window and the rows returned for it. */
export interface RankedEarningsSection<T> {
  /** Inclusive first day, ISO `"YYYY-MM-DD"`. */
  windowStart: string;
  /** Inclusive last day, ISO `"YYYY-MM-DD"`. */
  windowEnd: string;
  /** Full event count before tier or limit truncation. */
  totalInWindow: number;
  rows: T[];
}

/** Recently reported and upcoming earnings ranked by importance. */
export interface RankedEarnings {
  /** When the ranking was computed, epoch seconds. */
  asOf: number;
  reported: RankedEarningsSection<RankedReportedEarnings>;
  upcoming: RankedEarningsSection<RankedUpcomingEarnings>;
}

/**
 * The response of `earnings.getSummaries()`: the usual {@link PreviewResponse}
 * envelope over a quarter array, plus the envelope `ticker`.
 */
export interface EarningsSummariesResponse extends PreviewResponse<EarningsQuarter[]> {
  /**
   * The listing the quarters' per-share figures (such as EPS highlights) are quoted
   * for. Summaries are stored under a company's primary share class, so `BRK-A`
   * answers `"BRK.B"` and `GOOG` answers `"GOOGL"`. Absent on older responses.
   */
  ticker?: string;
}

export interface GetEarningsSummariesOptions {
  /**
   * Max quarters returned, 1 to 40. Omitted, the API applies its own default
   * of 12. A FREE key receives one quarter whatever you pass.
   */
  limit?: number;
}

export interface GetRecentEarningsOptions {
  /** Look-back window in days, 1 to 31. Omitted, the API applies its own default of 7. */
  days?: number;
  /** Max rows returned, 1 to 100. Omitted, the API applies its own default of 50. */
  limit?: number;
}

export interface GetEarningsStatisticsOptions {
  /** Statistics window. Omitted, the API uses `last_completed_week`. */
  window?: "last_completed_week" | "week_to_date" | "trailing_52w" | "all_time";
}

export interface GetRankedEarningsOptions {
  /** Reported look-back window, 1 to 31. Omitted, the API uses 14. */
  reportedDays?: number;
  /** Maximum reported rows, 1 to 50. Omitted, the API uses 12. */
  reportedLimit?: number;
  /** Upcoming window, 1 to 31. Omitted, the API uses 7. */
  upcomingDays?: number;
  /** Maximum upcoming rows, 1 to 50. Omitted, the API uses 12. */
  upcomingLimit?: number;
}

/**
 * What lifts the gate on a preview response, in a form you can show a user directly.
 *
 * Present only when `isPreview` is `true`. Every field is optional: the copy and the
 * offer are set server-side and can change without an SDK release, so read what is
 * there rather than depending on any one field.
 */
export interface UpgradeHint {
  /** Plan that lifts the gate, e.g. `"PRO"`. */
  plan?: string;
  /** One sentence naming what was withheld. Safe to show verbatim. */
  message?: string;
  /** Current price, including any active discount code. */
  price?: string;
  /** Where to complete the upgrade. */
  url?: string;
  /** What an automated caller should do with this object. */
  relay?: string;
  /**
   * Tickers whose full data a FREE key can read (the sample companies). Sent on a
   * `PRO_REQUIRED` preview only.
   */
  sampleTickers?: string[];
}

/**
 * A free key's monthly allowance of full options dossiers, as reported on the options summary
 * envelope by `stocks.getOptionsSummary()`.
 *
 * The allowance belongs to the account, so every key on it draws from one count, and another
 * request can spend it between two of your calls. Branch on `isPreview` for what a response
 * is; read this for how many full dossiers are left.
 */
export interface DossierAllowance {
  /** Full dossiers the account receives per calendar month. */
  limit: number;
  /**
   * Full dossiers left after this call, never negative: `0` on the last full dossier and on
   * every headline preview. A sample company's dossier leaves it unchanged.
   */
  remaining: number;
  /**
   * When the allowance next resets, as Unix epoch seconds: the start of the first day of next
   * month, Eastern time.
   */
  resetsAt: number;
}

export interface PreviewResponse<T> {
  isPreview: boolean;
  previewReason: PreviewReason | null;
  /** Sorted, distinct paths masked, omitted or shortened in a Free preview. Empty if nothing was withheld. */
  withheldFields?: string[];
  /**
   * How to lift the gate. Present only on a preview; absent from full responses.
   * Surface `message` and `url` to your user rather than hard-coding a price.
   */
  upgrade?: UpgradeHint;
  /**
   * `true` only when a FREE caller received real, full data because the ticker is one of
   * the sample companies. It never marks placeholder data. Absent otherwise.
   */
  sampleCompany?: boolean;
  /**
   * Size of the full result set, before any truncation your response went through.
   *
   * Sent whenever the server knows that number and the response might not hold all of it:
   * on a preview (`isPreview: true`), so you can render "showing N of totalCount", and on a
   * paged endpoint such as `politicians.getActivity`, where it is the full match count for
   * your filters on every tier, including a PRO response with `isPreview: false`.
   *
   * Absent on the endpoints that simply return everything, so a missing `totalCount` means
   * "ask `data` for the count", never "zero results".
   */
  totalCount?: number;
  /**
   * Sent, when available, only on options summary responses (`stocks.getOptionsSummary()`)
   * for a free key: how many full dossiers the account has left this calendar month, and when
   * that count resets. It can ride full dossiers, headline previews and sample-company
   * dossiers alike, but a dossier can also arrive without it, so treat it as optional on every
   * response. Absent on a PRO key, on a delisted ticker and on a summary with no snapshot
   * (`data: null`).
   */
  dossierAllowance?: DossierAllowance;
  data: T;
}

// ── Entity Metrics (v2 Serving Metrics) ───────────────────

/** Supported metric types for the v2 Serving Metrics API. */
export type MetricType =
  | "mentions"
  | "sentiment"
  | "sentisense_score"
  /**
   * The SentiSense Rating score, 0 to 100. Time series only: it has no source
   * breakdown, so `getDistribution` answers with an empty distribution for it.
   */
  | "sentisense_rating"
  | "social_dominance"
  | "creators"
  /**
   * New written Apple App Store reviews per day, for a product entity with a tracked app (an
   * entity slug such as `"Instagram"`, not a ticker). Written reviews are a small share of all
   * ratings; `app_all_ratings_count` counts every rating. Count metric: read the point's `value`.
   */
  | "app_review_count"
  /**
   * Average stars, 1.0 to 5.0, of that day's new written App Store reviews, which skew lower
   * than all ratings (`app_all_ratings_avg`). Product entities with a tracked app only.
   */
  | "app_rating"
  /**
   * All new App Store ratings that day, star-only and written together. Absent on days with no
   * net new ratings or when the store's totals fell. Product entities with a tracked app only.
   * Count metric: read the point's `value`.
   */
  | "app_all_ratings_count"
  /**
   * Average stars, 1.0 to 5.0, of the ratings counted in `app_all_ratings_count`; absent on the
   * same days. Over a range, weight each day by `app_all_ratings_count` for the period average.
   * Product entities with a tracked app only.
   */
  | "app_all_ratings_avg";

/** Options for `EntityMetrics.getMetrics()`. */
export interface MetricsOptions {
  /** Metric to retrieve. Defaults to `"sentiment"`. */
  metricType?: MetricType;
  /** Start of the time range (epoch milliseconds). */
  startTime?: number;
  /** End of the time range (epoch milliseconds). */
  endTime?: number;
  /** Maximum number of data points to return. */
  maxDataPoints?: number;
}

/** Options for `EntityMetrics.getDistribution()`. */
export interface MetricDistributionOptions {
  /** Dimension to break the metric down by. Defaults to `"source"`. */
  dimension?: string;
  /** Start of the window (epoch milliseconds). Omit both for the API's default, the last 7 days. */
  startTime?: number;
  /** End of the window (epoch milliseconds). Defaults to now. */
  endTime?: number;
}

/** A single data point returned by the v2 time-series metrics endpoint. */
/**
 * The value envelope on a {@link ServingMetric}. For a count metric (e.g. `mentions`) the
 * scalar is `value` directly (a number); for a value metric (e.g. `sentiment`, a polarity in
 * [-1, 1]) it is nested one level deeper at `value.value`.
 */
export interface ServingMetricValue {
  value: number | { value: number; valueType?: string };
  type?: string;
  valueType?: string;
  [key: string]: unknown;
}

export interface ServingMetric {
  /** Unix timestamp in milliseconds. */
  timestamp: number;
  /** The metric type, e.g. "SENTIMENT" or "MENTIONS". */
  metricType?: string;
  /**
   * The full metric value, including the stats block. For just the scalar, prefer the flat
   * `value` field below; this nests the scalar at `metricValue.value` (count metrics) or
   * `metricValue.value.value` (value metrics, e.g. sentiment polarity).
   */
  metricValue?: ServingMetricValue;
  /**
   * The flattened scalar reading for this point: the polarity for a `sentiment` metric, the
   * count for `mentions`. Populated on the wire, so prefer it over walking `metricValue`.
   * Absent when the point has no reading (treat as "no reading", not `0`).
   */
  value?: number;
  [key: string]: unknown;
}

/** Distribution data returned by the v2 distribution endpoint. */
export interface MetricDistribution {
  /** The metric queried. */
  metricType?: string;
  /** The dimension the metric is broken down by, e.g. "source". */
  dimension?: string;
  /** Dimension value to a number whose meaning `valueType` gives. Empty when there is no data. */
  distribution?: Record<string, number>;
  /**
   * `"SHARE_PERCENT"` for a count metric (mentions, creators): each value is a percentage share
   * of the total, summing to about 100. `"MEAN"` for a value metric (sentiment): each value is
   * the mean reading on the metric's own scale, never a share.
   */
  valueType?: "SHARE_PERCENT" | "MEAN";
  [key: string]: unknown;
}

/** One dimension a metric can be broken down by, as listed by `entityMetrics.getSlices()`. */
export interface MetricSlice {
  /** The metric the slice applies to. */
  metricType: string;
  /** Dimension key, e.g. `"source"`. */
  dimension: string;
  /** The dimension's values present in the data. */
  values: string[];
  /** Human-readable label for the dimension. */
  displayName: string;
}

/**
 * What `entityMetrics.getMeanBy()` groups a metric by: `"source"` (News, Reddit, X, YouTube and
 * the other tracked sources), `"publisher"`, or `"type"` (the entity's own reading, under the key
 * `"root"`). Case-sensitive.
 */
export type MetricDimension = "source" | "publisher" | "type";

/** Options for `EntityMetrics.getMeanBy()`. */
export interface MetricMeanByOptions {
  /** Start of the window (epoch milliseconds). Omit both for the API's default, the last 7 days. */
  startTime?: number;
  /** End of the window (epoch milliseconds). Defaults to now. */
  endTime?: number;
  /**
   * `"mentions"` weights each day's reading by that day's mention count, so each mention counts
   * once instead of each day. Sentiment only; values with fewer than 10 mentions in the window are
   * left out. Omit it for the plain mean, where each day counts once.
   */
  weighting?: "mentions";
}

/** The two baselines `entityMetrics.getBaselines()` can return. */
export type MetricBaselineType = "HISTORICAL_WEEKLY" | "PEER_WEEKLY";

/**
 * One day inside a {@link MetricBaselineWeek}.
 *
 * `baselineValue` is a mean over the metric rows stored for that day, breakdown rows included,
 * so it is not in the unit of `entityMetrics.getMetrics()` (see {@link MetricBaselineWeek}).
 */
export interface MetricBaselineDay {
  /** The day, `"MONDAY"` through `"SUNDAY"`. */
  dayOfWeek: string;
  /** Mean of the stored rows for that day, in the row unit, not the daily series' unit. */
  baselineValue: number;
  /** Number of stored rows behind `baselineValue` (rows, not days). */
  dataPoints: number;
  /**
   * `true` when enough data stands behind the value to read it as a baseline: at least 3 stored
   * rows for a historical baseline, enough contributing peers for a peer baseline.
   */
  hasReliableData: boolean;
  [key: string]: unknown;
}

/**
 * One week of a {@link MetricBaseline}.
 *
 * Units: `averageValue` and each day's `baselineValue` are plain means over the metric rows stored
 * for the entity in that week or on that day, breakdown rows (per source and so on) included. They
 * are not in the unit of `entityMetrics.getMetrics()`: for `"mentions"` they typically sit several
 * to more than ten times below the daily counts. To judge whether a day is unusual, compare it with
 * the metric's own trailing daily values, such as the 30-day median from `getMetrics()`.
 */
export interface MetricBaselineWeek {
  /** ISO week label, e.g. `"2026-W50"`. */
  weekOf: string;
  /** Mean of the week's stored rows, in the row unit described above. */
  averageValue: number;
  /** Number of stored rows behind `averageValue` (rows, not days). */
  dataPoints: number;
  /** Start of the week (epoch milliseconds). */
  weekStartTimestamp: number;
  /** Per-day breakdown within the week, only the days that have rows. */
  dailyData?: MetricBaselineDay[];
  [key: string]: unknown;
}

/** One baseline series: the entity against its own past, or against comparable entities. */
export interface MetricBaseline {
  /** The metric the baseline was computed for. */
  metricType: string;
  /** `"HISTORICAL_WEEKLY"` (the entity's own past) or `"PEER_WEEKLY"` (its peers). */
  baselineType: MetricBaselineType;
  /** Peer group behind a `"PEER_WEEKLY"` baseline; `null` on `"HISTORICAL_WEEKLY"`. */
  peerGroup: string | null;
  /** Weekly points, oldest first. */
  weeklyData: MetricBaselineWeek[];
  /** When the baseline was last recomputed (epoch milliseconds). */
  lastUpdated: number;
  [key: string]: unknown;
}

/** Response of `entityMetrics.getBaselines()`: weekly baselines for one entity's metric. */
export interface MetricBaselines {
  /** The metric queried, as given. */
  metricType: string;
  /** The baseline types this response carries, a key of `baselines` each; empty when none has been computed. */
  availableBaselines: MetricBaselineType[];
  /** The baseline to show first: `"HISTORICAL_WEEKLY"`. */
  defaultBaseline: MetricBaselineType;
  /** A display hint for charts: whether to draw the baseline without the reader asking. */
  showByDefault: boolean;
  /** Baseline type to baseline. A type is absent when no baseline has been computed for it yet. */
  baselines: Partial<Record<MetricBaselineType, MetricBaseline>>;
  [key: string]: unknown;
}

// ── News signals: event counts and headline scores ───────────

/**
 * The window for `newsSignals.getEventCounts()`, `getHeadlineScores()` and their market forms:
 * either `days`, or `from` and `to` together. Omit all three for the API's default, the last 30
 * closed days.
 */
export type NewsSignalsOptions =
  | {
      /** Closed days ending with yesterday (New York), 1 to 90. Not combined with `from` and `to`. */
      days?: number;
      from?: never;
      to?: never;
    }
  | {
      /** First day, `"YYYY-MM-DD"` (US Eastern), 2026-10-07 or later. Give it with `to`. */
      from: string;
      /**
       * Last day, `"YYYY-MM-DD"`, on or after `from`. A later day than yesterday is served as
       * yesterday, and the window holds at most 366 days.
       */
      to: string;
      days?: never;
    };

/** One category of an event-counts response, in display order. */
export interface EventCategory {
  /** Category key, as used in each day's `categories`, e.g. `"RESULTS"`. */
  key: string;
  /** Display name, e.g. `"Results and outlook"`. */
  name: string;
  /** The story event types this category groups, the same values as a story's `eventTypes`. */
  eventTypes: string[];
}

/** One closed US Eastern day of an event-counts response. */
export interface EventCountsDay {
  /** The day, `"YYYY-MM-DD"` (US Eastern). */
  date: string;
  /** News headlines tagged to the entity that day; on the market route, every news headline of the day. */
  headlines: number;
  /** Headlines the events model placed in a category or in no event. */
  classified: number;
  /** Classified headlines that report no event. */
  noEvent: number;
  /** `classified - noEvent`, which is also the sum of `categories`. */
  withEvent: number;
  /** Headlines per category key, every key present, zero included. */
  categories: Record<string, number>;
}

/**
 * Daily news event counts, from `newsSignals.getEventCounts()` and
 * `newsSignals.getMarketEventCounts()`. Today is never served, and a day not counted yet is
 * absent from `days`.
 */
export interface EventCounts {
  /** The entity as sent, or `"market"` on the market route. */
  entity: string;
  /** First day of the window, `"YYYY-MM-DD"`; on a free preview, the first of the last 7 closed days. */
  from: string;
  /** Last day of the window, `"YYYY-MM-DD"`. */
  to: string;
  /** Newest day in `days`, `"YYYY-MM-DD"`; `null` when no day is served. */
  asOf: string | null;
  /** `"America/New_York"`, the calendar the days are counted in. */
  timezone: string;
  /**
   * First day served when the window reaches back before the day the events model began covering
   * this entity's headlines, `"YYYY-MM-DD"`; `null` when the whole window is covered.
   */
  coverageStart: string | null;
  /** The categories, in display order. */
  categories: EventCategory[];
  /** One entry per counted day, oldest first. */
  days: EventCountsDay[];
}

/** One level of a headline score, lowest first: headlines scored in `[from, to)` on the 0 to 100 scale. */
export interface HeadlineScoreLevel {
  /** Display name, e.g. `"Hedged forecast"`. */
  name: string;
  /** Lowest score in the level, inclusive. */
  from: number;
  /** Score where the next level starts, exclusive; `null` for the top level. */
  to: number | null;
  /** Whether the level counts toward the day's `strong`. */
  strong: boolean;
}

/**
 * One score definition of a headline-scores response. A headline is strong on the score when it
 * scores `strongFrom` or more; one scored below the lowest level counts in `rated` only.
 */
export interface HeadlineScore {
  /** Score key, as used in each day's `scores`: `"UNCERTAINTY"`, `"PROMOTION"` or `"RESOLUTION"`. */
  key: string;
  /** Display name, e.g. `"Expressed uncertainty"`. */
  name: string;
  /** The score, on the 0 to 100 scale, from which a headline counts as strong. */
  strongFrom: number;
  /** What strong means for this score, in words. */
  strongLabel: string;
  /** The score's levels, lowest first. */
  levels: HeadlineScoreLevel[];
}

/** One score on one day of a headline-scores response. */
export interface HeadlineScoreCounts {
  /** Headlines that received this score, at most the day's `rated`. */
  rated: number;
  /** Headlines that scored `strongFrom` or more, the sum of the strong levels. */
  strong: number;
  /** Headlines per level, in the order of the score's `levels`. */
  levels: number[];
}

/** One closed US Eastern day of a headline-scores response. */
export interface HeadlineScoresDay {
  /** The day, `"YYYY-MM-DD"` (US Eastern). */
  date: string;
  /** News headlines tagged to the entity that day; on the market route, every news headline of the day. */
  headlines: number;
  /** Headlines the decision models scored, at most `headlines`. */
  rated: number;
  /**
   * Headlines strong on at least one score, each counted once, so it can be less than the sum of
   * the scores' `strong`.
   */
  strongHeadlines: number;
  /** Per score key, that day's counts. */
  scores: Record<string, HeadlineScoreCounts>;
}

/**
 * Daily headline score counts, from `newsSignals.getHeadlineScores()` and
 * `newsSignals.getMarketHeadlineScores()`. These are counts per day, not the SentiSense Score.
 */
export interface HeadlineScores {
  /** The entity as sent, or `"market"` on the market route. */
  entity: string;
  /** First day of the window, `"YYYY-MM-DD"`; on a free preview, the first of the last 7 closed days. */
  from: string;
  /** Last day of the window, `"YYYY-MM-DD"`. */
  to: string;
  /** Newest day in `days`, `"YYYY-MM-DD"`; `null` when no day is served. */
  asOf: string | null;
  /** `"America/New_York"`, the calendar the days are counted in. */
  timezone: string;
  /**
   * First day served when the window reaches back before the day the events model began covering
   * this entity's headlines, `"YYYY-MM-DD"`; `null` when the whole window is covered.
   */
  coverageStart: string | null;
  /** The score definitions, in display order. */
  scores: HeadlineScore[];
  /** One entry per counted day, oldest first. */
  days: HeadlineScoresDay[];
}

// ── Market Mood & Market Summary ─────────────────────────────

/** One of the readings behind the Market Mood, in `market.signals`. Match on `key`. */
export interface MarketMoodSignal {
  key:
    | "social_sentiment"
    | "market_direction"
    | "fear_gauge"
    | "social_momentum"
    | "spy_trend"
    | "options_flow"
    | (string & {});
  label: string;
  /** 0 to 100. */
  value: number;
  /** Against about 7 days ago. `null` when there is not enough history. */
  change?: number | null;
}

/** One day of Market Mood history. A reading is `null` on a day it had none. */
export interface MarketMoodHistoryPoint {
  /** New York day, `"YYYY-MM-DD"`. */
  date: string;
  /** Epoch milliseconds. */
  timestamp: number;
  score: number;
  socialSentiment?: number | null;
  marketDirection?: number | null;
  /** Risk appetite, read from the VIX and inverted. */
  fearGauge?: number | null;
  socialMomentum?: number | null;
  spyTrend?: number | null;
  optionsFlow?: number | null;
}

/** The market-wide Market Mood. */
export interface MarketMoodMarket {
  /** 0 to 100. `null` when there is no data. */
  currentScore: number | null;
  /** One of seven bands, `"Extreme Fear"` to `"Extreme Greed"`, or `"---"` without a score. */
  phase: string;
  /** Against about 7 days ago. `null` when there is not enough history. */
  weeklyChange: number | null;
  /** Up to six, only those in the latest reading. */
  signals: MarketMoodSignal[];
  /** Oldest first. */
  history: MarketMoodHistoryPoint[];
}

/** One sector's Market Mood. */
export interface MarketMoodSector {
  /** 0 to 100. */
  currentScore: number;
  phase: string;
  /** Against about 7 days ago. `null` when there is not enough history. */
  weeklyChange?: number | null;
}

export type MarketMood = {
  market: MarketMoodMarket;
  /** By GICS sector name. */
  sectors: Record<string, MarketMoodSector>;
};

/** Options for `MarketMoodResource.get()`. */
export interface MarketMoodOptions {
  /** Days of history to return. Omit to get the API's default of 180. */
  days?: number;
}

/** A stock named on a {@link SentimentSectorRow}. */
export interface SentimentStockRef {
  /** Member stock ticker. */
  ticker?: string;
  /** That stock's sentiment polarity, from -1 (bearish) to 1 (bullish). */
  value?: number;
}

/**
 * One stock's SentiSense Score shift inside its own sector, from a {@link SentimentSectorRow}'s
 * `scoreShifts`. `scoreChange7d` compares two averages that end on the same day, the 7-day
 * average Score minus the 30-day average Score; it is not the change since a week ago.
 *
 * The API omits a field rather than sending `null`, so every field is optional.
 */
export interface SentimentSectorScoreShift {
  /** Stock ticker. */
  ticker?: string;
  /** Company name. */
  companyName?: string;
  /** `"improving"` for a rising Score, `"deteriorating"` for a falling one. */
  category?: "improving" | "deteriorating" | (string & {});
  /** The stock's 30-day average SentiSense Score. */
  score30d?: number;
  /** Band label for `score30d`. */
  score30dLabel?: string;
  /** The stock's 7-day average SentiSense Score. */
  score7d?: number;
  /** Band label for `score7d`. */
  score7dLabel?: string;
  /**
   * `score7d` minus `score30d`, in Score points, computed before rounding. The two averages and the
   * difference are rounded independently, so the printed fields can differ by 0.0001.
   */
  scoreChange7d?: number;
  /** Mentions of the stock over the last 7 days. */
  mentions7d?: number;
}

/**
 * One of a sector's most mentioned stocks, from a {@link SentimentSectorRow}'s `mostMentioned`.
 * A mention count measures attention only and says nothing about direction.
 *
 * The API omits a field rather than sending `null`, so every field is optional.
 */
export interface SentimentSectorMostMentioned {
  /** Stock ticker. */
  ticker?: string;
  /** Company name. */
  companyName?: string;
  /** Mentions of the stock over the last 7 days. */
  mentions7d?: number;
  /**
   * `mentions7d` as a share of the sector's `totalMentions`, from 0 to 1, rounded down to 4
   * decimals so a sector's shares never add up past 1.
   */
  mentionShare?: number;
  /** The stock's 7-day average SentiSense Score. Omitted when the stock has none. */
  score7d?: number;
  /** Band label for `score7d`. Omitted with it. */
  score7dLabel?: string;
}

/**
 * One GICS sector on `marketMood.getSentimentSectors()`, read against the market's own
 * news-and-social tone. Compare sectors on `consensusVsMarket`: financial news reads positive as
 * a genre, so `meanSentiment` is bullish for most sectors on most days.
 *
 * The API omits a field rather than sending `null`, so every field is optional.
 */
export interface SentimentSectorRow {
  /** GICS level-1 sector name, e.g. `"Information Technology"`. */
  sector?: string;
  /** Mean sentiment polarity across the sector's covered stocks, from -1 to 1. */
  meanSentiment?: number;
  /** Tone label for `meanSentiment`. */
  label?: "Bullish" | "Neutral" | "Bearish" | (string & {});
  /** Mean SentiSense Score across the sector's covered stocks: signed, conviction-weighted, with no fixed range. */
  meanScore?: number;
  /** Band label for `meanScore`. */
  scoreLabel?: string;
  /**
   * The sector's directional-consensus ratio over its stocks' summed bullish and bearish
   * mentions, between -1 and 1. A tone ratio on its own scale, not a SentiSense Score.
   */
  consensusRatio?: number;
  /**
   * `consensusRatio` minus the snapshot's `marketConsensusRatio`. Positive means the sector runs
   * hotter than the market over the same window; negative means cooler than the market, which
   * is not the same as bearish.
   */
  consensusVsMarket?: number;
  /** Band label for `consensusVsMarket`. */
  consensusLabel?: "Hotter than market" | "In line with market" | "Cooler than market" | (string & {});
  /** Summed bullish mentions of the sector's stocks over the window. */
  bullMentions?: number;
  /** Summed bearish mentions of the sector's stocks over the window. */
  bearMentions?: number;
  /** Member stocks that had a sentiment reading. */
  stockCount?: number;
  /** Summed mention volume across those stocks. */
  totalMentions?: number;
  /** The sector's most bullish member stock. */
  topStock?: SentimentStockRef;
  /** The sector's most bearish member stock. */
  bottomStock?: SentimentStockRef;
  /**
   * The sector's own largest SentiSense Score shifts: up to 5 `"improving"` stocks, largest
   * first, then up to 5 `"deteriorating"`, most negative first. Only stocks that clear the movers
   * board's mention floor and carry both averaged Scores appear. An empty array means no stock
   * in the sector qualified that day; absent on a snapshot written before this field existed.
   */
  scoreShifts?: SentimentSectorScoreShift[];
  /**
   * Up to 5 of the sector's most mentioned stocks over the last 7 days, most mentioned first.
   * An empty array means no covered stock had a mention; absent on a snapshot written before
   * this field existed.
   */
  mostMentioned?: SentimentSectorMostMentioned[];
}

/**
 * The per-sector sentiment rollup returned by `marketMood.getSentimentSectors()`, a daily
 * precomputed snapshot. Before the first snapshot is built, `sectors` is empty and the other
 * fields are absent.
 */
export interface SentimentSectors {
  /** Snapshot schema version, e.g. `"1.0"`. */
  schemaVersion?: string;
  /** When the rollup was computed, epoch seconds. */
  generatedAt?: number;
  /** New York calendar day the snapshot represents, ISO `YYYY-MM-DD`. */
  asOf?: string;
  /** One-line summary: the most and least bullish sector, and the covered stock count. */
  narrative?: string;
  /**
   * The whole covered universe's directional-consensus ratio for the window, between -1 and 1:
   * the market reading each row's `consensusVsMarket` is measured against.
   */
  marketConsensusRatio?: number;
  /** One row per GICS sector. */
  sectors: SentimentSectorRow[];
}

/**
 * One day of sentiment breadth: how the covered stocks split between bullish, neutral and
 * bearish, each stock casting one vote by its mean sentiment.
 *
 * The `*Pct` fields count stocks; the `*MentionPct` fields weight the same votes by each stock's
 * mention volume. When the two disagree, a few heavily covered names are carrying the tone.
 * Shares are percentages from 0 to 100 (`51.5` means 51.5%). The API omits a field rather than
 * sending `null`, so every field is optional.
 */
export interface SentimentBreadthBucket {
  /** New York calendar day of this bucket, ISO `YYYY-MM-DD`. */
  date?: string;
  /** Stocks with a reading that cleared the snapshot's `minMentions`: the breadth denominator. */
  coveredStocks?: number;
  /** Summed mention volume across those stocks. */
  totalMentions?: number;
  /** Covered stocks classified bullish. */
  bullish?: number;
  /** Covered stocks classified neutral. */
  neutral?: number;
  /** Covered stocks classified bearish. */
  bearish?: number;
  /** Bullish share of covered stocks, in percent. */
  bullishPct?: number;
  /** Neutral share of covered stocks, in percent. */
  neutralPct?: number;
  /** Bearish share of covered stocks, in percent. */
  bearishPct?: number;
  /** `bullishPct` minus `bearishPct`, in percentage points, from -100 to 100. */
  netBreadth?: number;
  /** Bullish share of mentions rather than of stocks, in percent. */
  bullishMentionPct?: number;
  /** Neutral share of mentions, in percent. */
  neutralMentionPct?: number;
  /** Bearish share of mentions, in percent. */
  bearishMentionPct?: number;
  /**
   * Population standard deviation of the covered stocks' sentiment polarity (each from -1 to 1):
   * high when stocks disagree with each other, low when they share one mood. Absent when fewer
   * than two stocks are covered.
   */
  sentimentDispersion?: number;
}

/**
 * Market-wide sentiment breadth returned by `marketMood.getSentimentBreadth()`, a daily
 * precomputed snapshot. Before the first snapshot is built, `series` is empty and the other
 * fields are absent.
 */
export interface SentimentBreadth {
  /** Snapshot schema version, e.g. `"1.0"`. */
  schemaVersion?: string;
  /** When the rollup was computed, epoch seconds. */
  generatedAt?: number;
  /** New York calendar day the snapshot represents, ISO `YYYY-MM-DD`. */
  asOf?: string;
  /** Minimum mention volume for a stock to count toward breadth. */
  minMentions?: number;
  /** The newest entry of `series`, also served on its own here. */
  latest?: SentimentBreadthBucket;
  /** Daily buckets, oldest to newest. */
  series: SentimentBreadthBucket[];
}

/** AI-generated market summary with headline and analysis. */
export interface MarketSummary {
  /** Not sent by the API; kept for backward compatibility. */
  totalMentions?: number;
  /** Not sent by the API; kept for backward compatibility. */
  topActiveStocks?: string[];
  /** Timestamp when this data was last updated (epoch milliseconds). */
  lastUpdated: number;
  /** 1-2 sentence headline/punchline (may be null if unavailable). */
  headline: string | null;
  /** Full markdown analysis content (may be null if unavailable). */
  expandedContent: string | null;
  /** Timestamp when the AI summary was generated (epoch seconds, may be null). */
  generatedAt: number | null;
}

// ── Insights ─────────────────────────────────────────────────

/** A single AI-generated trading insight. */
export interface Insight {
  /** Category of the signal (e.g., `"insider_buy_signal"`, `"institutional_position_change"`, `"volume_anomaly_high"`). */
  insightType: string;
  /** Full AI-generated description of the signal. */
  insightText: string;
  /** Model confidence score (0.0–1.0). */
  confidence: number;
  /** Signal priority: `"low"`, `"medium"`, or `"high"`. */
  urgency: "low" | "medium" | "high";
  /** When this insight was generated (epoch seconds). */
  generatedAt: number;
  /** Source document references (may be null). */
  docRefs?: Record<string, unknown>[] | null;
  /** JSON string with additional signal metadata (may be null). */
  metadata?: string | null;
}

/** A locked insight entry shown to free users: metadata only, no insight text. */
export interface LockedInsight {
  insightType: string;
  urgency: string;
  generatedAt: number;
}

/** Options for `Insights.stock()`. */
export interface GetInsightsOptions {
  /** Filter by urgency level: `"low"`, `"medium"`, or `"high"`. */
  urgency?: string;
  /** Filter by insight type (e.g., `"insider_buy_signal"`). */
  insightType?: string;
}

// ── KPIs ───────────────────────────────

/** One period value in a KPI time series. */
export interface KpiDataPoint {
  /** e.g. "Q2 FY2026" */
  period: string;
  /** ISO date, e.g. "2025-12-27" */
  date: string;
  value: number;
  /** Preliminary flag; often null. */
  isEstimate?: boolean | null;
}

/** A single KPI time series for a company. */
export interface KpiSeries {
  /** Stable per-ticker identifier, e.g. "iphone_revenue". */
  id: string;
  /** Human-readable name, e.g. "iPhone Revenue". */
  name: string;
  /** Logical category, e.g. "product_revenue", "segment_revenue". */
  category: string;
  /** Unit of measurement, e.g. "USD". */
  unit: string;
  /** Display hint, e.g. "currency_abbreviated". */
  displayFormat: string;
  /** Default chart type, e.g. "bar" or "line". */
  chartType: string;
  /** Time-series data points. */
  values: KpiDataPoint[];
  /** Citation for the source filing. */
  sourceRef?: string;
  /** Set when the company has stopped reporting this metric. */
  discontinued?: boolean | null;
  /** Optional human-readable note about discontinuation. */
  discontinuedNote?: string | null;
}

/** Full KPI payload for a company. Returned by `client.stocks.getKpis`. */
export interface CompanyKpisData {
  ticker: string;
  companyName: string;
  cik?: string;
  lastUpdated: string;
  kpis: KpiSeries[];
}

/** Lightweight coverage entry. Returned by `client.stocks.listKpiCoverage`. */
export interface KpiCoverageEntry {
  ticker: string;
  companyName: string;
  lastUpdated: string;
  kpiCount: number;
  /** `true` for the sample companies, whose full data a FREE key can read. Absent otherwise. */
  sampleCompany?: boolean;
}

/** Coverage listing envelope: count + list of covered tickers. */
export interface KpiCoverageResponse {
  count: number;
  tickers: KpiCoverageEntry[];
}

/** Lightweight KPI metadata tuple. Returned by `client.stocks.getKpiTypes`. */
export interface KpiTypeEntry {
  id: string;
  name: string;
  category: string;
  chartType: string;
}


// ── Ontology ────────────────────────────────────────────────

/**
 * An ontology entity, as returned by `ontology.getPopularEntities()`. Address it by
 * `urlSlug` and label it with `displayName`.
 */
export type OntologyEntity = {
  /** Human-readable name, e.g. `"Elon Musk"`. */
  displayName: string;
  /** Entity type, e.g. `"PERSON"`, `"COMPANY"`, `"PRODUCT_OR_SERVICE"`. */
  type: string;
  /** Ticker of the stock this entity is most closely related to, when it has one. */
  relatedStock?: string | null;
  /** Handle the metric and document endpoints address this entity by. `null` when it has none. */
  urlSlug?: string | null;
  /** A person's title. `null` for non-people. */
  title?: string | null;
  /** A product's category. `null` for non-products. */
  category?: string | null;
  /** App Store id when the product has a tracked companion app. Omitted otherwise. */
  appId?: string | null;
};


// ── Trackers ────────────────────────────────────────────────
//
// Trackers are observational data products. Every tracker (institution rankings,
// hedge-fund reported returns, social trackers, market monitoring
// dashboards) returns the same standardized `TrackerSnapshot` envelope.
// Dispatch on `viewType` to pick a renderer; consumers write one renderer per
// viewType and get every tracker for free.

/** Per-tracker discovery row returned by `client.trackers.list()`. */
export interface TrackerListing {
  trackerId: string;
  displayName: string;
  /** Coarse grouping for hub filtering: `"institutional"`, `"epidemiology"`, etc. */
  category: string;
  /** Sentence-long subtitle for hub cards + API discovery. */
  description: string;
  /** Renderer hint: `"table"`, `"choropleth"`, `"timeseries"`, `"heatmap"`. */
  viewType: string;
  /** Access tier: `"free"` or `"pro"`. A `pro` tracker truncates to a free preview for FREE callers; a `free` tracker returns the full snapshot to everyone. */
  accessTier?: string;
  /** Fragment on `/methodology` explaining the tracker (e.g. `"#institution-rankings"`). */
  methodologyAnchor: string;
  /** Expected snapshot refresh cadence, in seconds. Informational. */
  refreshIntervalSeconds: number;
  /** Canonical detail URL (e.g. `"/api/v1/trackers/institution-concentration"`). */
  canonicalUrl: string;
  /**
   * What this tracker accepts through `client.trackers.get(id, { filter })`: one entry per
   * key, each with the complete list of accepted values. Absent on a tracker with no filters.
   */
  filters?: TrackerFilter[];
}

/** One filter a tracker accepts, as listed by `client.trackers.list()`. */
export interface TrackerFilter {
  /** Filter name, e.g. `"state"`. */
  key: string;
  /** The complete list of accepted values, e.g. `["AZ", "FEDERAL", "TX"]`. */
  values: string[];
}

/**
 * Query parameters for `client.trackers.get()`. Each is optional and provider-specific;
 * other keys are passed through as query parameters.
 */
export interface TrackerGetParams {
  /**
   * Which universe a scoped tracker returns, e.g. `"nasdaq100"` for `market-heatmap`.
   * A value the tracker does not serve throws `APIError` with `code: "invalid_scope"`.
   */
  scope?: string;
  /**
   * For the institution rankings: overrides the default filer-category filter. Pass `""`
   * to open the universe across all categories.
   */
  category?: string;
  /**
   * Narrows a tracker that declares `filters`. An object such as
   * `{ state: "TX", category: "local" }` or the wire string `"state:TX,category:local"`.
   * An unknown key or value, or a filter on a tracker with none, throws `APIError` with
   * `status: 400` and `code: "invalid_filter"`.
   */
  filter?: string | Record<string, string>;
  [param: string]: string | number | boolean | Record<string, string> | undefined;
}

/** Discovery envelope returned by `client.trackers.list()`. */
export interface TrackerListResponse {
  trackers: TrackerListing[];
}

/** One row of a `viewType: "table"` tracker: a ranked leaderboard cell. */
export interface TrackerTableRow {
  /** 1-based rank on the sort the tracker is built for; may be null. */
  rank: number | null;
  /** Stable identifier for the entity (CIK, ticker, etc.). */
  rowId: string;
  /** Display name. */
  name: string;
  /** Optional category tag (e.g. `"HEDGE_FUND"`). */
  category: string | null;
  /** Optional canonical link to the entity behind the row (e.g. `"/institutions/Berkshire-Hathaway"`). */
  url?: string | null;
  /** Per-cell metric values; each carries its own label and unit. */
  metrics: TrackerMetricValue[];
  /** The stock symbol the row is about, when it is about one company. Absent otherwise. */
  ticker?: string;
  /** ISO calendar day (`YYYY-MM-DD`) a row's stated term ends. Absent when it has none. */
  endsDate?: string;
  /**
   * Two-letter state codes a record names (`data-center-moratoriums` company filings). A row
   * appears under a `state` filter for each of them. Absent when it names none.
   */
  statesNamed?: string[];
  /**
   * Any other named cell a tracker writes on the row, such as the `market-heatmap` columns
   * (`marketCap`, `changePercent`, ...).
   */
  [field: string]: unknown;
}

/**
 * A labeled quantitative reading attached to a row, geo region, or
 * time-series point. `value` is `unknown` because it can be a number or a
 * status string ("Severe", "Resolved") without forcing a separate type.
 */
export interface TrackerMetricValue {
  label: string;
  value?: unknown;
  unit?: string | null;
  trend?: string | null;
  /** Primary-source URL for this cell's value, when the tracker is citation-backed. */
  sourceUrl?: string | null;
  /** Short quote from the primary source supporting this cell's value. */
  sourceQuote?: string | null;
  /** The period this cell refers to (e.g. "2025", "2026-YTD"), when it varies per row. */
  periodLabel?: string | null;
}

/** Top-of-page stat tile. A tracker may have 0–N headline metrics. */
export interface TrackerHeadlineMetric {
  label: string;
  value: unknown;
  unit?: string | null;
  asOf?: string | null;
  methodologyNote?: string | null;
  trend?: string | null;
}

/** One geographic row for a `viewType: "choropleth"` tracker. */
export interface TrackerGeoEntry {
  geoId?: string | null;
  /** Two-letter ISO country code, when applicable. */
  isoCode?: string | null;
  /** FIPS code with leading zeros preserved (e.g. `"06"`), when applicable. */
  fips?: string | null;
  name: string;
  metrics: TrackerMetricValue[];
  lastEvent?: { date?: string; url?: string; summary?: string } | null;
}

/** One point on a time series for a `viewType: "timeseries"` tracker. */
export interface TrackerTimeSeriesPoint {
  /** Free-form date string; trackers pick the granularity. */
  date: string;
  label?: string | null;
  values: TrackerMetricValue[];
}

/** A notable event (outbreak, disruption, enforcement action). */
export interface TrackerEvent {
  id: string;
  title: string;
  status: string;
  asOf?: string | null;
  severity?: string | null;
  geoIds?: string[] | null;
  metrics?: TrackerMetricValue[] | null;
  summary?: string | null;
  sources?: TrackerSourceRef[] | null;
}

/** Recent news/alert signal. `tier`: 1=authoritative, 2=secondary, 3=mainstream press. */
export interface TrackerSignal {
  tier?: number | null;
  source: string;
  publishedAt: string;
  url: string;
  summary?: string | null;
}

/** Citation reference. */
export interface TrackerSourceRef {
  name: string;
  url: string;
  date?: string | null;
}

/**
 * Standardized envelope every tracker returns. Exactly one of the payload
 * fields (`rows`, `geo`, `timeSeries`) is populated based on `viewType`;
 * `headline`, `events`, `signals`, `sources`, and `narrative` are
 * companion fields that may appear on any tracker.
 */
export interface TrackerSnapshot {
  trackerId: string;
  /** Optional sub-scope (e.g. `"us"` for hantavirus). Null for unscoped trackers. */
  scope?: string | null;
  schemaVersion: string;
  displayName: string;
  description?: string | null;
  /** Renderer hint: `"table"`, `"choropleth"`, `"timeseries"`, `"heatmap"`. */
  viewType: string;
  /** Free-form "data as of" label (typically a quarter, date, or week). */
  asOf?: string | null;
  generatedAt?: string | null;
  generatedBy?: string | null;
  /** Optional Markdown narrative. */
  narrative?: string | null;
  headline?: TrackerHeadlineMetric[] | null;
  geo?: TrackerGeoEntry[] | null;
  timeSeries?: TrackerTimeSeriesPoint[] | null;
  /** Populated when `viewType === "table"`. */
  rows?: TrackerTableRow[] | null;
  events?: TrackerEvent[] | null;
  signals?: TrackerSignal[] | null;
  sources?: TrackerSourceRef[] | null;
}

/**
 * Wire response from `client.trackers.get()`. The snapshot is at `.data`;
 * for FREE callers on a PRO-gated tracker, `isPreview` is `true`, `data`
 * carries a truncated row set, and `totalCount` reports the full set size.
 */
export interface TrackerSnapshotResponse {
  isPreview: boolean;
  /** A Free key gets `"PRO_REQUIRED"` on a gated tracker. Full responses carry `null`. */
  previewReason: PreviewReason | null;
  /** Sorted, distinct paths masked, omitted or shortened in a Free preview. Empty if nothing was withheld. */
  withheldFields?: string[];
  /** Full row count before truncation. Only set on preview responses. */
  totalCount?: number;
  /** How to lift the gate. Only set on preview responses. */
  upgrade?: UpgradeHint;
  data: TrackerSnapshot;
}

// ── Indexes ─────────────────────────────────────────────────

/** Per-index discovery row returned by `client.indexes.list()`. */
export interface IndexListing {
  indexId: string;
  displayName: string;
  /** One-sentence summary, suitable for a card subtitle. */
  description: string;
  /** Output scale: `"SENTIMENT"` (signed, -1 to +1) or `"PERCENT_0_100"`. Set axis bounds from this, not from the id. */
  scale: string;
  /** Access tier: `"free"` or `"pro"`. Every index is `"free"` today; read it rather than assuming. */
  accessTier?: string;
  /**
   * Richest view of this index, which is NOT always the detail route. Market
   * Mood points at `/api/v2/market-mood`, which carries a phase band, weekly
   * change, per-signal breakdown and per-sector map that the shared envelope
   * cannot hold. Every advertised `indexId` still resolves on
   * {@link Indexes.get}, so a generic client can iterate the listing without
   * special-casing anything.
   */
  canonicalUrl: string;
}

/** Discovery envelope returned by `client.indexes.list()`. */
export interface IndexListResponse {
  indexes: IndexListing[];
}

/** One entity's row in a basket index's constituent breakdown. */
export interface IndexConstituent {
  /** Ontology entity id, resolvable via the entities API. */
  kbEntityId: string;
  displayName: string;
  /** The entity's role in this basket; the role is what carries the weight. */
  role: string;
  /** Relative weight on this date. `0` when `staleness` is `"OUT_OF_SEGMENT"`. */
  weight: number;
  /** The entity's own reading. */
  value: number | null;
  /** Mentions behind that reading in the lookback window. */
  mentionsCount: number | null;
  /**
   * `"FRESH"` (mentioned inside the lookback), `"CARRIED_FORWARD"` (last known
   * value standing in), `"EXCLUDED"` (no usable reading, renormalized out), or
   * `"OUT_OF_SEGMENT"` (not in the basket on this date, reported only for
   * transparency).
   */
  staleness: string;
  /**
   * Reserved. The API currently returns `null` here on every constituent, so do
   * not build on it. To get the same number today, compute `weight * value`
   * over the sum of `weight` across constituents whose `staleness` is not
   * `"EXCLUDED"`.
   */
  contribution: number | null;
  /** Detail page for the entity, or `null` when there is no resolvable target. */
  link: string | null;
}

/**
 * Latest reading for one index, returned by `client.indexes.get()`.
 *
 * Two archetypes share this envelope, and the difference is load-bearing. A
 * **basket** index (`fed-sentiment`, `ai-sentiment`) weight-averages tracked
 * entities, so `constituents`, `basketSize`, `coverage` and `totalMentions`
 * describe how the headline was built. A **composite** index (`market-mood`) is
 * built from signals rather than entities, so those four are `null` *by
 * construction*, not because data is missing. Branch on them; never treat
 * `null` there as an error.
 */
export interface IndexSnapshot {
  indexId: string;
  displayName: string;
  /** Date the reading covers, `"YYYY-MM-DD"`. Bucket start for weekly indexes. */
  asOf: string;
  /** The headline scalar, on `scale`. */
  value: number | null;
  scale: string;
  /** Constituents that actually contributed. `null` on a composite index. */
  coverage: number | null;
  /** Constituents in the basket on this date. `null` on a composite index. */
  basketSize: number | null;
  /** Mentions behind the reading. `null` on a composite index. */
  totalMentions: number | null;
  /** How the value was computed, and what any `null` fields mean. */
  methodologyNote: string;
  /** Per-entity breakdown. `null` on a composite index. */
  constituents: IndexConstituent[] | null;
}

/** One point on an index's scalar series. */
export interface IndexHistoryPoint {
  /** `"YYYY-MM-DD"`. */
  date: string;
  value: number | null;
  /**
   * Mean of the published `value`s dated in the `smoothingDays` calendar days ending at this point,
   * this point included, on the same scale as `value`. `null` when fewer than 4 of those days have
   * a reading, and on every point of an index that serves no smoothed line (`smoothingDays` null).
   */
  smoothed?: number | null;
}

/**
 * Historical series returned by `client.indexes.history()`.
 *
 * Point spacing follows the index, not the calendar: a weekly index emits one
 * point per Monday-Sunday bucket, a daily index one per day, and Market Mood
 * trading days only. Thin or low-coverage buckets are withheld rather than
 * published, so `history` can be shorter than `days` and can contain gaps. Plot
 * against `date`; never assume a fixed interval, and never read a missing date
 * as zero.
 */
export interface IndexHistoryResponse {
  indexId: string;
  displayName: string;
  scale: string;
  /** The window you requested, echoed back. */
  days: number;
  /**
   * Calendar days behind each point's `smoothed`: `7` for a daily index, `null` for an index that
   * serves no smoothed line (weekly indexes, Market Mood).
   */
  smoothingDays?: number | null;
  history: IndexHistoryPoint[];
}

// ── Screener ─────────────────────────────────────────────────

/** One selectable value of an `ENUM` screener field. */
export interface ScreenerFieldOption {
  /** The number a filter carries for this reading. */
  value: number | null;
  /** Display copy. */
  label: string;
}

/**
 * One filterable field from `client.screener.fields()`.
 *
 * Build a filter UI from this rather than hardcoding the field list, and new
 * fields appear without an SDK release.
 *
 * `type` is `"NUMBER"`, `"ENUM"` or `"STRING"`:
 *
 * - `NUMBER` takes a scalar `value` and the comparison ops in `ops`.
 * - `ENUM` is an ordinal with a fixed set of readings; `options` carries them
 *   and `ops` is `["EQ"]`.
 * - `STRING` (ETF universe only) takes `IN` / `NOT_IN` against `values`, which
 *   is populated from the live universe rather than a static list, so pickers
 *   stay current.
 */
export interface ScreenerFieldDescriptor {
  /** The name a filter's `fieldName` carries, e.g. `"SENTI_SCORE_7D"`. */
  name: string;
  label: string;
  /** UI grouping, e.g. `"Sentiment"`, `"Analyst"`, `"Technical"`. */
  group: string;
  type: "NUMBER" | "ENUM" | "STRING" | (string & {});
  /** e.g. `"SCORE"`, `"PERCENT"`, `"USD"`. `null` on unitless fields. */
  unit: string | null;
  ops: string[];
  sortable: boolean;
  /** Suggested input step for a numeric control. */
  step: number | null;
  placeholder: string | null;
  description: string;
  /** `ENUM` fields only; `null` otherwise. */
  options: ScreenerFieldOption[] | null;
  /**
   * Thresholds worth offering as one-tap presets. On the SentiSense Score
   * fields these are the band edges (5, 13, 23).
   */
  quickValues: string[] | null;
  /** `STRING` fields only, populated from the live universe; `null` otherwise. */
  values: string[] | null;
}

/**
 * Both field catalogs, returned by `client.screener.fields()`.
 *
 * `stock` backs {@link Screener.run}; `etf` backs {@link Screener.runEtfs}. The
 * two universes do not share a field vocabulary, so a name from one is not
 * valid in the other.
 */
export interface ScreenerFieldCatalog {
  stock: ScreenerFieldDescriptor[];
  etf: ScreenerFieldDescriptor[];
}

/**
 * One filter leg. Filters are ANDed together; there is no OR, so run two
 * screens and merge.
 *
 * Identify the field with `fieldName`. The curated plans from
 * `client.screener.screens()` use the older `field` key instead, and both are
 * accepted on the way in, so read either when inspecting a plan you did not
 * build yourself.
 *
 * Numeric ops take `value`; `IN` / `NOT_IN` take `values` and are only
 * meaningful on the ETF universe's string fields.
 */
export interface ScreenerFilter {
  fieldName?: string;
  /** Legacy field key, as emitted by the curated screens. */
  field?: string;
  op: "GTE" | "LTE" | "GT" | "LT" | "EQ" | "NEQ" | "IN" | "NOT_IN";
  value?: number;
  values?: string[];
}

/** Sort spec. Nulls sort last regardless of direction. */
export interface ScreenerSort {
  fieldName?: string;
  /** Legacy field key, as emitted by the curated screens. */
  field?: string;
  dir: "ASC" | "DESC";
}

/**
 * A filter and sort plan. The same shape works for both universes; the endpoint
 * you call decides which one runs, so `universe` on a plan you pass in is a
 * no-op.
 *
 * `limit` is deliberately not on this object: it rides next to the plan on the
 * request, because a plan is a stored object and paging is a transport concern.
 */
export interface ScreenerPlan {
  universe?: "STOCK" | "ETF";
  /** Absent on a curated screen that only sorts, such as "Top volume". */
  filters?: ScreenerFilter[];
  sort?: ScreenerSort;
  /** Present on curated plans; ignored on execution. */
  intent?: string;
  /** Present on curated plans; ignored on execution. */
  summary?: string;
}

/**
 * A curated screen from `client.screener.screens()`.
 *
 * `plan` round-trips straight back into {@link Screener.run} (or
 * {@link Screener.runEtfs} when `plan.universe === "ETF"`), so a curated screen
 * is both a ready-made query and a worked example of the plan shape.
 *
 * `id` is stable and safe to persist. `name` and `summary` are display copy and
 * may be revised. Two conventions in the names are load-bearing: `+` means both
 * conditions hold, `vs` means the two sides disagree.
 */
export interface FeaturedScreen {
  id: string;
  name: string;
  summary: string;
  plan: ScreenerPlan;
}

/** Envelope returned by `client.screener.screens()`. */
export interface ScreenerScreensResponse {
  screens: FeaturedScreen[];
}

/**
 * One matching stock. Every row carries the full field set rather than only the
 * fields you filtered on, so you can sort or post-process client side without a
 * second call. A field with no data for that ticker is `null`, and a row
 * missing the field you filtered on never matches in either direction.
 *
 * `sentiSenseScore7D` / `sentiSenseScore1M` are the SentiSense Score, not
 * sentiment polarity: unbounded, banded at 5 / 13 / 23 either side of zero.
 */
export interface ScreenerRow {
  ticker: string;
  /** 7-day average SentiSense Score. */
  sentiSenseScore7D: number | null;
  /** 1-month average SentiSense Score. */
  sentiSenseScore1M: number | null;
  /**
   * True when the 7-day Score window holds fewer than 10 directional mentions (bullish plus
   * bearish). It does not change the Score and is not filterable. Absent when sample metadata
   * is unavailable.
   */
  sentiSenseScore7DThinSample?: boolean;
  /** Same as `sentiSenseScore7DThinSample` for the 30-day Score, at fewer than 20 directional mentions. */
  sentiSenseScore1MThinSample?: boolean;
  /** 7-day Score minus the 1-month baseline; positive means strengthening. */
  scoreChange7D: number | null;
  /** Side of the neutral band the 7-day Score sits on: `1` / `0` / `-1`. */
  sentimentDirection: number | null;
  socialDominance: number | null;
  mentionShare: number | null;
  mentionVelocity: number | null;
  /**
   * Mentions over the last 3 complete New York days, the newer count `mentionVelocity`
   * compares. `null` for a stock with no mention history, `0` for one with history but no
   * mentions in the window; absent from a server older than the field.
   */
  mentionsLast3D?: number | null;
  /**
   * Mentions over the 3 days before those. `mentionVelocity` is `null` when this is below 10.
   * Neither count is filterable.
   */
  mentionsPrior3D?: number | null;
  dominanceChange: number | null;
  /** USD. */
  marketCap: number | null;
  currentPrice: number | null;
  changePercent: number | null;
  change: number | null;
  volume: number | null;
  week52High: number | null;
  week52Low: number | null;
  /** Signed-negative percent below the 52-week high. */
  pctOff52wHigh: number | null;
  /** Signed-positive percent above the 52-week low. */
  pctOff52wLow: number | null;
  /** Share of rating analysts saying buy, 0..100. Higher is more bullish. */
  analystBuyRatioPct: number | null;
  analystTargetUpsidePct: number | null;
  analystCount: number | null;
  analystRatingMomentum30D: number | null;
  /** Vendor 1-to-5 scale. **INVERTED: 1.0 is strong buy.** */
  analystRatingMean: number | null;
  pctOff200dMa: number | null;
  pctOff50dMa: number | null;
  /** Ordinal: `1` golden cross, `-1` death cross, `0` neither. */
  maCrossState: number | null;
  return1M: number | null;
  return3M: number | null;
  return6M: number | null;
  return1Y: number | null;
  volatility30D: number | null;
  /** Daily Score values for the last 7 days, oldest first. */
  sentisenseScoreBars7D: number[] | null;
  /** Weekly-grouped Score values across the last 30 days, oldest first. */
  sentisenseScoreBars30D: number[] | null;
  /** Daily closes for the last 30 days, oldest first. */
  priceSparkline30D: number[] | null;
  /** Epoch seconds: when the row's snapshot was built. For the price's age read `priceAsOf`. */
  lastUpdated: number | null;
  /**
   * When the market data behind `currentPrice`, `change` and `changePercent` is from, epoch
   * **milliseconds**: the same field and unit as `priceAsOf` on the quote endpoints. `null`
   * outside regular hours, on a previous-close fallback, and when no quote was available, so
   * read `null` as unknown rather than fresh. Absent on responses from before the field
   * shipped.
   */
  priceAsOf?: number | null;
  /** SentiSense Rating letter, `"A"` to `"F"`. `null` for an unrated stock. */
  ratingLetter?: string | null;
  /** The graded 0-100 Rating score a Rating sort orders by. `null` when unrated. */
  ratingScore?: number | null;
  /** The 0-100 rank among the stocks rated that day, before risk adjustments. `null` when unrated. */
  ratingPercentile?: number | null;
  /**
   * IV rank, 0-100: where implied volatility sits in its own trailing one-year range. End of
   * day, from the nightly options board; `optionsAsOf` says which session. `null` when the
   * stock has no reading; absent on responses from before the field shipped.
   */
  ivRank1y?: number | null;
  /** Put volume divided by call volume in that session. End of day. */
  pcVol?: number | null;
  /** Percentile, 0-100, of `pcVol` against the stock's own trailing year. End of day. */
  pcVolPctl1y?: number | null;
  /** Percentile, 0-100, of the 25-delta skew against the stock's own trailing year. End of day. */
  skew25dPctl1y?: number | null;
  /** Composite 0-100 options interest score; `null` when unscored. End of day. */
  optionsInterestScore?: number | null;
  /** Dollar premium of the session's largest unusual contract; `null` when there was none. End of day. */
  maxUnusualPremium?: number | null;
  /**
   * Options-implied 90% expected move over 20 trading sessions as a **fraction** of price
   * (`0.2` is 20%), the same number as `expectedMove20d` on the options endpoints. End of day.
   */
  expectedMove20d?: number | null;
  /**
   * ISO date (`YYYY-MM-DD`) of the session the options values are from. `null` when no valid
   * options overview row was joined for the ticker; individual readings may still be `null` when
   * the date is present.
   */
  optionsAsOf?: string | null;
}

/**
 * One matching fund.
 *
 * The two Score readings answer different questions.
 * `constituentsWeightedSentisense` is the holdings-weighted SentiSense Score
 * across what the fund actually owns, which is usually the one you want;
 * `directSentisense` is the Score from chatter about the fund ticker itself,
 * which on a broad index fund is mostly macro noise.
 */
export interface EtfScreenerRow {
  ticker: string;
  name: string;
  issuer: string | null;
  assetClass: string | null;
  trackedIndex: string | null;
  /** AUM in USD. */
  marketCap: number | null;
  /** Percent points: `0.09` means 0.09%. */
  expenseRatio: number | null;
  currentPrice: number | null;
  changePercent: number | null;
  priceChange: number | null;
  volume: number | null;
  week52High: number | null;
  week52Low: number | null;
  pctOff52wHigh: number | null;
  pctOff52wLow: number | null;
  weightedAnalystUpside: number | null;
  weightedConsensusLabel: string | null;
  weightedInsiderNet30d: number | null;
  weightedInsiderNet90d: number | null;
  /** Holdings-weighted SentiSense Score across the fund's constituents. */
  constituentsWeightedSentisense: number | null;
  /** SentiSense Score from chatter about the fund ticker itself. */
  directSentisense: number | null;
  /** How much of the fund's weight had constituent data behind the weighted Score. */
  weightCoveredPct: number | null;
  holdingsCount: number | null;
  totalKnownHoldings: number | null;
  /** `true` when the holdings set behind the aggregates is incomplete. */
  partial: boolean | null;
  /** Epoch seconds. */
  lastUpdated: number | null;
  /**
   * IV rank, 0-100: where implied volatility sits in its own trailing one-year range. End of
   * day, from the nightly options board; `optionsAsOf` says which session. `null` when the
   * fund has no reading; absent on responses from before the field shipped.
   */
  ivRank1y?: number | null;
  /** Put volume divided by call volume in that session. End of day. */
  pcVol?: number | null;
  /** Percentile, 0-100, of `pcVol` against the fund's own trailing year. End of day. */
  pcVolPctl1y?: number | null;
  /** Percentile, 0-100, of the 25-delta skew against the fund's own trailing year. End of day. */
  skew25dPctl1y?: number | null;
  /** Composite 0-100 options interest score; `null` when unscored. End of day. */
  optionsInterestScore?: number | null;
  /** Dollar premium of the session's largest unusual contract; `null` when there was none. End of day. */
  maxUnusualPremium?: number | null;
  /**
   * Options-implied 90% expected move over 20 trading sessions as a **fraction** of price
   * (`0.2` is 20%), the same number as `expectedMove20d` on the options endpoints. End of day.
   */
  expectedMove20d?: number | null;
  /**
   * ISO date (`YYYY-MM-DD`) of the session the options values are from. `null` when no valid
   * options overview row was joined for the ticker; individual readings may still be `null` when
   * the date is present.
   */
  optionsAsOf?: string | null;
}

/** Request body for both execute endpoints. */
export interface ScreenerExecuteOptions {
  plan: ScreenerPlan;
  /** Optional ticker subset. Omit to screen the whole tracked universe. */
  tickers?: string[];
  /** Rows to return. Defaults to 100 server-side, caps at 500. */
  limit?: number;
}

/**
 * Stock screen results.
 *
 * `matched` is how many rows the plan matched *before* `limit` was applied, so
 * truncation is visible: when `matched` exceeds `limit` you are looking at the
 * top slice under the plan's sort, not the whole answer.
 */
export interface ScreenerExecuteResponse {
  results: ScreenerRow[];
  matched: number;
  limit: number;
}

/** ETF screen results. Same envelope; `matched` is the pre-limit count. */
export interface EtfScreenerExecuteResponse {
  results: EtfScreenerRow[];
  matched: number;
  limit: number;
}

// Consumer Pulse, ontology detail and SEC risk-factor changes

export interface PulseMeta {
  tier: string;
  omitted?: number;
  maxIds?: number;
  eligibleCount?: number;
  productCount?: number;
}

export interface PulseCompany {
  slug?: string;
  name: string;
  ticker?: string;
  listingCoverage?: string;
  listing?: string;
}

export interface PulseLinks {
  social?: string;
}

export interface PulseAnomaly {
  kind: string;
  since: string;
  zscore: number;
  drivers: string[];
}

export interface PulseConfidence {
  score: number;
  historyDays: number;
  driverCount: number;
}

export interface PulseCoverage {
  status: string;
  observedThrough?: string | null;
}

export interface PulsePerDay {
  current: number;
  baseline: number;
}

export interface PulseContributor {
  driver: string;
  /** Percent: 12.0 means 12 percent. */
  change: number;
  perDay?: PulsePerDay;
}

export interface PulseAttention {
  trend: string;
  /** Percent: 12.0 means 12 percent. `null` when no source qualifies. */
  change?: number | null;
  anomaly?: PulseAnomaly | null;
  confidence: PulseConfidence;
  drivers: string[];
  driverLevels: Partial<Record<string, number>>;
  contributors: PulseContributor[];
  coverage: PulseCoverage;
}

export interface PulseTrendingRow {
  slug: string;
  name: string;
  kind: string;
  company?: PulseCompany | null;
  attention: PulseAttention;
  links: PulseLinks;
}

export interface PulseTrending {
  /** ISO calendar day, YYYY-MM-DD. */
  asOf: string;
  window: string;
  kind: string;
  rows: PulseTrendingRow[];
  meta: PulseMeta;
  isPreview: boolean;
  previewReason?: string;
  withheldFields?: string[];
  upgrade?: UpgradeHint;
  totalCount?: number;
}

export interface PulseTopPost {
  url: string;
  /** Unix epoch seconds. */
  publishedAt: number;
  interactions: number;
}

/** One week of posts on an official account. Beta: the API may stop sending it without notice. */
export interface PulseOfficialPosts {
  status: string;
  /** Unix epoch seconds. */
  weekStart: number;
  /** Unix epoch seconds. */
  weekEnd: number;
  posts: number;
  interactions: number;
  /** Percent: 12.0 means 12 percent. */
  change?: number | null;
  topPost?: PulseTopPost;
}

export interface PulsePlatform {
  platform: string;
  metric: string;
  /** Percent: 12.0 means 12 percent. */
  change?: number;
  series?: [string, number][];
}

export interface PulseSocialProduct {
  slug: string;
  name: string;
  attention: PulseAttention;
  platforms: PulsePlatform[];
  officialPosts?: PulseOfficialPosts;
}

export interface PulseAccountMetric {
  metric: string;
  value: number;
  /** Percent: 12.0 means 12 percent. */
  change?: number | null;
}

export interface PulseAccount {
  platform: string;
  handle: string;
  /** ISO calendar day, YYYY-MM-DD. */
  asOf: string;
  metrics: PulseAccountMetric[];
}

export interface PulseCompanySocial {
  company: PulseCompany;
  /** ISO calendar day, YYYY-MM-DD. */
  asOf: string;
  window: string;
  attention: PulseAttention;
  products: PulseSocialProduct[];
  accounts: PulseAccount[];
  links: PulseLinks;
  meta: PulseMeta;
  officialPosts?: PulseOfficialPosts;
  isPreview: boolean;
  previewReason?: string;
  withheldFields?: string[];
  upgrade?: UpgradeHint;
  sampleCompany?: boolean;
}

export interface PulseEntityRow {
  urlSlug: string;
  name: string;
  type: string;
  parentTicker?: string;
  parentListingCoverage?: string;
  parentListing?: string;
  mentionsDaily: number[];
  mentions7d: number;
  mentionsPrior7d?: number;
  /** Fraction, not a percent: 1.27 means 127 percent. Absent without a comparable prior week. */
  wow?: number;
  appReviewCount7d?: number;
  appRating?: number;
  sentiment?: number;
  sentimentDelta7d?: number;
  unpricedAttention?: boolean;
  description?: string;
}

export interface PulseEntities {
  /** ISO 8601 timestamp, UTC. */
  asOf: string;
  windowDays: number;
  meta: PulseMeta;
  rows: PulseEntityRow[];
  isPreview: boolean;
  previewReason?: string;
  withheldFields?: string[];
  upgrade?: UpgradeHint;
}

export interface PulseUnpricedAttention {
  urlSlug?: string;
  name: string;
  flaggedOn: string;
}

export interface PulseStockProducts {
  /** ISO 8601 timestamp, UTC. */
  asOf: string;
  ticker: string;
  name: string;
  windowDays: number;
  /** Fraction, not a percent: -0.024 means -2.4 percent. */
  priceChange7d?: number | null;
  meta: PulseMeta;
  unpricedAttention: PulseUnpricedAttention[];
  products: PulseEntityRow[];
  isPreview: boolean;
  previewReason?: string;
  withheldFields?: string[];
  upgrade?: UpgradeHint;
  sampleCompany?: boolean;
}

export interface PulseDiscoveryRow {
  name: string;
  relation: string;
  state: string;
  discoveredOn: string;
  confidence: number;
  mentionCount: number;
  distinctDocCount: number;
  groundingTier?: string;
  parentName?: string;
  parentTicker?: string;
  parentListingCoverage?: string;
  parentListing?: string;
  urlSlug?: string;
}

export interface PulseDiscoveries {
  /** ISO 8601 timestamp, UTC. */
  asOf: string;
  meta: PulseMeta;
  rows: PulseDiscoveryRow[];
}

export interface EntityReference {
  name: string;
  urlSlug?: string | null;
  type: string;
  ticker?: string;
  listingCoverage?: string;
  listing?: string;
}

export interface EntityModelLine {
  name: string;
  urlSlug?: string | null;
  introduced?: string;
  retired?: string;
}

export interface EntityRole {
  role: string;
  since?: string;
  until?: string;
  company: EntityReference;
}

export interface EntityFounding {
  year?: string;
  company: EntityReference;
}

export interface EntityProfile {
  about?: string;
  aliases?: string[];
  maker?: EntityReference;
  family?: EntityReference;
  introduced?: string;
  retired?: string;
  modelLines?: EntityModelLine[];
  appStoreUrl?: string;
  xHandle?: string;
  roles?: EntityRole[];
  founderOf?: EntityFounding[];
  nationality?: string;
  founded?: string;
  headquarters?: string;
}

export interface EntityRelationProperties {
  role?: string;
  since?: string;
  until?: string;
  year?: string;
  introduced?: string;
  retired?: string;
}

export interface EntityRelation {
  type: string;
  direction: string;
  properties?: EntityRelationProperties;
  via?: EntityReference;
}

/** The entity you asked for. Address it by `urlSlug` and label it with `displayName`. */
export interface EntityDetailRow {
  /** Written `kb-person-65`. */
  id?: string;
  displayName: string;
  type: string;
  urlSlug?: string | null;
  relatedStock?: string | null;
  title?: string | null;
  category?: string | null;
  listingCoverage?: string;
  listing?: string;
  appId?: string;
  /** SEC company number, as ten-digit text. Companies only, when we hold one. */
  cik?: string;
}

/**
 * An entity tied to the one you asked for, with the `relation` between them. Address it by
 * `urlSlug` and label it with `displayName`.
 */
export interface RelatedEntity {
  displayName: string;
  type: string;
  urlSlug?: string | null;
  relatedStock?: string | null;
  title?: string | null;
  category?: string | null;
  listingCoverage?: string;
  listing?: string;
  appId?: string;
  relation?: EntityRelation;
}

export interface EntityDetail {
  entity: EntityDetailRow;
  description?: string;
  profile?: EntityProfile;
  latestMetrics: Partial<Record<string, number>>;
  relatedEntities: RelatedEntity[];
}

export interface WhatChangedBlock {
  op: string;
  /** Likeness of the two passages, 0 to 1. `null` when there is only one. */
  similarity?: number | null;
  /** `null` on an added passage. */
  oldExcerpt?: string | null;
  /** `null` on a removed passage. */
  newExcerpt?: string | null;
  oldParagraphs?: number;
  newParagraphs?: number;
}

export interface WhatChangedDiff {
  blocks: WhatChangedBlock[];
  paragraphsAdded: number;
  paragraphsRemoved: number;
  paragraphsModified: number;
  charsAdded: number;
  charsRemoved: number;
  changedRatio: number;
  noveltyRatio: number;
  topNewTerms: string[];
  identical: boolean;
}

export interface WhatChangedFiling {
  ticker: string;
  formType: string;
  accessionNo: string;
  /** ISO calendar day, YYYY-MM-DD. */
  filedAt: string;
  reportDate: string;
  section: string;
  materialityScore: number;
  materialityLabel?: string;
  noMaterialChanges: boolean;
  edgarUrl: string;
  diff?: WhatChangedDiff;
}

export interface WhatChanged extends PreviewResponse<WhatChangedFiling[]> {
  previewReason: string | null;
}

export interface PulseTrendingOptions {
  window?: "7d" | "30d";
  kind?: "product" | "company";
  limit?: number;
}

export interface PulseCompanySocialOptions {
  window?: "7d" | "30d";
  series?: boolean;
}

export interface PulseEntitiesOptions {
  days?: number;
}

export interface PulseStockProductsOptions {
  days?: number;
}

export interface PulseDiscoveriesOptions {
  limit?: number;
}

export interface WhatChangedOptions {
  form?: "10-K" | "10-Q";
  limit?: number;
}
