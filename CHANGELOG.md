# Changelog

## 1.0.0

From this release on, a name or a shape is removed only in a new major version. The README ends with
what to use for each name that is gone.

### Changed

- A price can be missing. Price fields are optional and nullable on `StockQuote`, `ExtendedHoursInfo`,
  `SimilarStock`, `EarningsReaction`, `RankedReportedEarnings`, the earnings statistics, analyst
  consensus, calls and coverage, fundamentals, 13F flows and `PulseStockProducts`, because an account
  without market prices gets `null` there. Check before you compute with one.
- Entity ids read `kb-person-65` everywhere (`kbEntityId`, `entityId` and an entity's own `id`),
  whichever spelling the API sent. Methods that take an id accept both spellings.
  Ids you stored as `kb/person/65`, and code that compares with that spelling, stop matching:
  replace the two slashes with dashes.
- `EntityDetail.relatedEntities` holds the new `RelatedEntity`. It has no `id`, and `relation`
  is there and no longer on `EntityDetailRow`.
- `Fundamentals`, `StockEntity`, `OntologyEntity` and `MarketMood` declare every field and no longer
  accept any other name, so a removed or misspelled field fails to compile. To read one by a computed
  name, or one the API adds later, cast to `Record<string, unknown>`.
- `MarketMood` is typed in full, and every response and option type can be imported by name.
- `stocks.getMetricsBreakdown` requires `startTime` and `endTime`, as the API does.
- The five rating counts on `AnalystConsensus` can be `null`. On a free preview they are hidden:
  `withheldFields` names them.
- Types that did not match the response: `FundamentalsPeriod.fiscalYear` is text; `filters` is
  absent on a curated screen that only sorts; `filerCount`, `baselineFilerCount`, `discontinued` and
  `discontinuedNote` can be `null`; `url` on a tracker row can be absent.

### Removed

TypeScript rejects each of these. Plain JavaScript gets no error for a field: one whose value is gone
reads as `undefined`, so search your code for these names. `client.kb` throws a `SentiSenseError` that
names `client.ontology`.

- `client.kb` and the types `KBEntity`, `InstitutionalFlowsResponse` and `InsightPreviewResponse`:
  use `client.ontology`, `OntologyEntity`, `InstitutionalFlows` and `PreviewResponse<Insight[]>`.
- `StockDetail.name`: use `simpleName` or `companyName`.
- `id` and `iconUrl` on the rows of `stocks.getEntities`, `ontology.getPopularEntities` and
  `relatedEntities`, and the never-sent `entityId` and `name`: use `urlSlug` and `displayName`.
- `DocumentSearchResponse.searchTicker`: use `matchedEntities`.
- `sharesOutstanding`, `source` and `timeframe` on a fundamentals period: use
  `weightedAverageSharesDiluted` or `weightedAverageSharesBasic`, `lineSources` and `fiscalPeriod`.
- `updatedAt` and `observedAt` on analyst consensus: use `updatedAtEpoch` and `observedAtEpoch`.
- `source` on analyst consensus history points, `SimilarStock.kbEntityId`,
  `RankedEarnings.rankingVersion` and `betaNotice` on the Rating: nothing replaces them.
- `hierarchicalKey` on `stocks.getMetricsBreakdown` rows: use `entityId`.
- The option `forced` on `stocks.getProfile`, which made the API fetch a profile again instead of
  answering from its cache. There is no replacement: leave it out and you get the cached profile.
- The option `forceRefresh` on `stocks.getAISummary`, which was no longer sent.

## 0.94.0

### Added

- `documents.getStories` accepts `ticker` alongside `filterHours` and `offset`.
- `institutional.listInstitutions` accepts `q` to search by name or slug.
  With `limit` set, `institutional.getHolders` accepts `sortBy: "sharesChange"`
  to rank holders by the change in their share count.
- `analyst.marketActivity` accepts `actionTypes`, `limit` and `offset` to page
  through matching actions.
- `IndexHistoryPoint.smoothed` and `IndexHistoryResponse.smoothingDays`: the trailing mean of the
  published readings, and the number of calendar days behind it.
- `matchedEntities` on `DocumentSearchResponse`: the entities a search resolved to, typed by the new
  `MatchedEntity`. Set by `documents.search` and `documents.getByEntity`.
- `cik` on the entity `ontology.getEntity` returns: a company's SEC number, as ten-digit text.
- `epsBasis` on quarterly analyst estimates and on past surprises, and `actualRevenue` on past
  surprises.

### Fixed

- The CLI no longer reports a rejected API key when an account's plan does not include market
  prices. It prints the API's message, says the key works, and exits with 1.
- `sentisense analysts` prints `n/a` for rating counts a free key does not get, not `0`.
- A proxy that refuses the connection (a 4xx answer such as 403 or 407) throws `NetworkError` at
  once instead of after four attempts. A proxy's 5xx answer is still retried.

### Deprecated

- `betaNotice` on the Rating, which is now always an empty string.

## 0.93.0

### Added

- Consumer Pulse covers trending products and companies, products by ticker,
  company social activity, attention for a list of entities and new discoveries.
- `ontology.getEntity` returns an entity profile and relationships by slug.
- `stocks.getWhatChanged` compares SEC risk factors across filings, with optional
  `form` and `limit` filters.

## 0.92.0

### Added

- `StockPrice.expiresEpochSecond` gives the cache expiration in Unix seconds.
  `InsiderTrade.isPlanPurchase` flags purchases made by a plan. Both fields are optional.
- Free previews can include `withheldFields`, a list of paths masked, omitted or shortened.
  An empty list means nothing was withheld. `previewReason` accepts new strings.

### Fixed

- Refused connections and unknown hosts (`ENOTFOUND` or `EAI_NONAME`) now throw `NetworkError`
  immediately. Temporary DNS failures (`EAI_AGAIN`) still retry with backoff. DNS errors keep
  their original system codes.
  Timeouts, dropped connections, rate limits and server errors keep their existing retry behavior.
- `init --json` returns the key once in `apiKey`. Set `SENTISENSE_API_KEY` before running
  the returned `starterCommand`.
- When a proxy is configured and `init` cannot connect, the CLI suggests `NODE_USE_ENV_PROXY=1`.

## 0.91.1

### Deprecated

- `source` on fundamentals periods.

### Changed

- Doc wording: "KB entity" is now "ontology entity" in doc comments.

## 0.91.0

### Added

- `entityMetrics.getMeanBy(symbol, metricType, dimension, options?)` returns the mean of a metric
  per source, publisher or type as a `Record<string, number>`. `options` takes a window
  (`startTime`, `endTime`) and `weighting: "mentions"`, which weights each day by its mentions so
  each mention counts once. Typed by the new `MetricDimension` and `MetricMeanByOptions`.
- `entityMetrics.getBaselines(symbol, metricType)` returns the weekly historical and peer baselines
  for a metric, typed by the new `MetricBaselines`, `MetricBaseline`, `MetricBaselineWeek`,
  `MetricBaselineDay` and `MetricBaselineType`. Baseline values are means over stored rows, not
  the daily series' unit; the types' comments say how to compare them.

## 0.90.0

### Added

- `client.ontology`, an `Ontology` resource with `getPopularEntities(): Promise<OntologyEntity[]>`
  and `searchEntities(q, options?)`, typed by the new `OntologyEntity`. Both read
  `/api/v1/ontology/entities/...`. `/api/v1/kb` is the earlier name for these routes; it still
  works and is deprecated.

### Changed

- `Fundamentals.source` is `""` (an empty string) where it used to be `"PROVIDER"`: no line on
  the period comes from the company's SEC filing. `"SEC"` and `"CURATED"` are unchanged.

### Deprecated

- `client.kb` is the earlier name of `client.ontology`: the same instance, marked
  `@deprecated`, so existing calls keep working and now read the ontology routes.
- `KBEntity` is the earlier name of `OntologyEntity` and stays exported as a deprecated alias of
  the same type.
- `source` on `AnalystConsensusHistoryPoint` is marked `@deprecated`. The API now always sends it
  as an empty string; it stays in the type so existing code keeps working, and will be removed
  in a future release. Stop reading it.

## 0.89.0

### Added

- `stocks.getFundamentalsPe(ticker, options)` for `GET /api/v1/stocks/fundamentals/pe`: the
  trailing and forward P/E at the latest price, and the trailing P/E over time, typed by the new
  `FundamentalsPe` (with `FundamentalsPeTrailing`, `FundamentalsPeForward`,
  `FundamentalsPeFiscalYear`, `FundamentalsPeHistory` and `FundamentalsPePoint`). Trailing P/E
  uses diluted GAAP EPS for the last twelve months, from the filings public before each history
  date; forward P/E uses the analysts' mean EPS estimate for the next twelve months.
  `GetFundamentalsPeOptions` takes `interval` (`"daily"`, `"weekly"`, `"quarterly"`, the API's
  default, or `"annual"`) and either `range` (`"1Y"` to `"MAX"`) or `from` and `to`; the types
  refuse `range` together with a date. `forward.fy1` and `forward.fy2` are PRO and optional: a
  free key gets them for the sample companies only. The response carries no prices.
- Screener stock rows type `mentionsLast3D` and `mentionsPrior3D`, the mention counts over the
  last 3 complete New York days and the 3 days before them, the two numbers `mentionVelocity`
  compares. Each is `null` for a stock with no mention history and absent from an older server's
  rows.
- `client.health()` checks that the API answers and accepts your key, without throwing. It sends
  one request, with no retries, to `GET /api/v1`, the API's key check, and resolves to a
  `HealthStatus`: `ok`, `reachable` (an HTTP response arrived), `keyValid` (`true`, `false` on a
  401 or 403, `null` when the response says nothing about the key), `status`, `latencyMs` and
  `error`, the error any other method would have thrown. The call does not count toward the
  monthly allowance; the per-minute limit still applies.
- `NetworkError`, thrown when no HTTP response arrived: a DNS failure, a refused or dropped
  connection, a proxy that refused the tunnel, a TLS failure or a timeout. It extends
  `SentiSenseError`. Its `message` gives the reason `fetch` buried in its cause ("getaddrinfo
  ENOTFOUND app.sentisense.ai", "connect ECONNREFUSED ...", "Proxy response (403) !== 200 when
  HTTP Tunneling") instead of a bare "fetch failed", `code` names it with the same values as the
  Python SDK (`"timeout"`, `"proxy_error"`, `"ssl_error"`, a system error name such as
  `"ENOTFOUND"` or `"ECONNREFUSED"`, else `"network_error"`), `status` is `undefined`, and `cause`
  is the error `fetch` threw. `SentiSenseError` declares `cause`.
- A `fetch` option: the `fetch` to send requests with, for a proxy, logging or tests. Node's
  built-in `fetch` ignores `HTTPS_PROXY` unless `NODE_USE_ENV_PROXY=1` is set on a Node version
  that supports it; undici's `fetch` with an `EnvHttpProxyAgent` fits the option as it is (see the
  README). New types `FetchFunction`, `FetchRequestInit` and `FetchResponse`. No new dependency.
  When a request fails, `HTTPS_PROXY` is set and the built-in `fetch` is in use, the error message
  says so.
- `documents.getStoryDetail()` returns a typed `StoryDetail`,
  `institutional.getInstitutionDetail()` returns `PreviewResponse<InstitutionDetail>`, and
  `stocks.getHistoricalRevenue()` returns `HistoricalRevenue`, instead of `unknown`.
  `InstitutionDetail` gains `successor`, `predecessors` and typed `optionPositions`
  (`InstitutionOptionPosition`).

### Changed

- `new SentiSense()` throws an `AuthenticationError` when no key was passed and
  `SENTISENSE_API_KEY` is not set, instead of building a client whose first call fails. Its
  `status` is `undefined`. `apiKey: null` still builds a client that sends no key.
- Dropped connections and timeouts are retried. A failure with no response is retried up to
  `maxRetries` times with the same backoff as a server error (about 1, 2 and 4 seconds, plus up
  to a second of jitter), then thrown as `NetworkError` with "(gave up after N attempts)" in its
  message. With the default `maxRetries: 3`, a machine that cannot reach the API now takes 7 to
  10 seconds to fail instead of failing at once, and a server that never answers takes up to four
  times `timeout` plus the backoff (about two minutes at the default 30 seconds). A request that
  timed out waiting for its response is sent again. Pass `maxRetries: 0` to fail at once.
- A request fetch refuses to send (an unsupported scheme or port in `baseUrl`) is not retried; its
  `SentiSenseError` message now carries fetch's reason, such as "fetch failed: bad port".
- Screener runs (`screener.run()`, `screener.runEtfs()`), the two POST calls, now retry the
  per-minute 429, server errors and network failures like every other call. They did not retry
  before.
- A timeout's message names the host: "Request to app.sentisense.ai timed out after 30000ms".

Runtime responses are unchanged. Code that implements or mocks the three newly typed methods
with a different return type needs updating.

## 0.88.0

### Added

- Sector sentiment rows type the sector's own Score shifts and most mentioned stocks.
  `marketMood.getSentimentSectors()` rows gain `scoreShifts` (`SentimentSectorScoreShift[]`): the
  sector's largest SentiSense Score shifts, up to 5 `"improving"` stocks (largest first) then up
  to 5 `"deteriorating"` (most negative first). `scoreChange7d` is the 7-day average Score minus
  the 30-day average, two windows ending the same day, not the change since a week ago. They
  also gain `mostMentioned` (`SentimentSectorMostMentioned[]`): up to 5 stocks by mentions over
  the last 7 days, each with its `mentionShare` of the sector's `totalMentions` and, when it has
  one, its 7-day Score. A mention count is attention only and says nothing about direction. Each
  array is empty when nothing qualified, and absent from an older server's response or a
  snapshot written before the fields existed.

## 0.87.0

### Added

- A `newsSignals` namespace with four methods for the API's daily news signals.
  `getEventCounts(symbol)` and `getMarketEventCounts()` count, per closed US Eastern day, the
  news headlines our events model classified and how many fall in each of seven categories;
  `getHeadlineScores(symbol)` and `getMarketHeadlineScores()` count the headlines our decision
  models scored strongly for uncertainty, promotional framing and resolution stage. Each takes `NewsSignalsOptions` (`days`
  from 1 to 90, or `from` and `to`) and returns a `PreviewResponse` of the new `EventCounts` or
  `HeadlineScores` type. A free key receives the last 7 closed days. They need the server release
  that serves these routes.
  `NewsSignalsOptions` is a union, so the types refuse `days` together with `from` or `to`, and
  `from` without `to` (or the reverse).

### Fixed

- `indexes.get()`, `indexes.history()` and `trackers.get()` now percent-encode the id, like every
  other method, so an id holding `/`, `?` or `#` stays inside its own path segment and the request
  stays on the method's route.
- Every method that puts an argument into the request path now refuses an empty or
  whitespace-only value, `"."` and `".."` with a `SentiSenseError` naming the method and the
  argument, before any request is sent. Only `entityMetrics.getSlices()` did this before; the
  others sent the request, and URL normalization could move it to a different route. Ordinary
  values send exactly the request earlier versions sent. The error's `code` is
  `"invalid_argument"` and its `status` is undefined, and the CLI exits 2 (bad usage) on it, not
  6 (network failure).

## 0.86.0

### Added

- `insider.getTrades()` takes an optional `limit` in a new `GetInsiderTradesOptions` type
  (which extends `GetInsiderOptions`, so `getActivity` and `getClusterBuys` are unchanged): the
  newest `limit` rows of the same window, with `totalCount` on the envelope holding the number
  of rows in the whole window on every tier. The server caps it at 1000 and rejects a value
  below 1. Omitting it returns every row, as before, and sends exactly the request earlier
  versions sent. It needs the server release of the week of 2026-11-23; an older server
  ignores it and returns every row.

## 0.85.1

### Fixed

- `AnalystConsensus` now types `updatedAtEpoch`, the row's as-of instant in epoch seconds
  (`number | null`, served on every tier including the free preview). The API already sent it.
- `calendar.getEarnings()` and the `sentisense earnings` preview note now say a PRO key sees about
  60 days ahead, matching the API. They said about 30 days.

## 0.85.0

### Added

- `AnalystEstimate` declares every field the docs list for a forward estimate row. New:
  `fiscalQuarter` (such as `"Q3 2026"`, the same label as the earnings calendar's) and
  `calendarPeriod` (the month the quarter ends, such as `"Jan 2027"`), both set on quarter rows
  and `null` on year rows; `fiscalPeriodEnd` (`"YYYY-MM-DD"`); and the revenue estimate,
  `revenueLow`, `revenueMean`, `revenueHigh` and `numberOfAnalystsRevenue` (US dollars, `null`
  when the row has no revenue estimate). The API already sent them; they are now typed.

### Changed

- The client sends a request only to a path under `/api/`. The `get` and `post` methods, marked
  internal but reachable, now throw `SentiSenseError` without sending anything when given any
  other path: a page path, a full URL or another host, a value that is not a string, or a path
  whose `..` segments resolve outside `/api/`. Before, they sent the request, with your API key,
  wherever the value pointed. Every method of this package calls an `/api/` path, so no method
  changes; only code that called `get` or `post` directly with such a path sees the error.

## 0.84.0

### Changed

- The declared types of eleven response fields now match what the API sends: `null` for today's
  sentiment reading until it lands, and on a stock quote a key left out when it has no value.
  Nothing changes at runtime: the API's responses are the same, and the types now describe them.
  A strict TypeScript caller may need a small change:

| Field | Old type | New type | What a strict TypeScript caller changes |
|---|---|---|---|
| `StockSentiment.sentisenseScore` | `?: number` | `?: number \| null` | Check for `null` before arithmetic or formatting, for example `s.sentisenseScore != null ? s.sentisenseScore.toFixed(1) : "n/a"`. Never read `null` as 0. |
| `StockSentiment.mentions` | `?: number` | `?: number \| null` | Check for `null` before arithmetic, as above. |
| `StockSentiment.latestDirection` | `?: string` | `?: string \| null` | Check for `null` before using it as a string; `direction` is the fallback. |
| `StockQuote.marketCap`, `peRatio`, `epsTTM` | `number \| null` | `?: number \| null` | Handle `undefined` too: `quote.marketCap ?? null` where a `number \| null` is expected, or test `!= null` instead of `!== null`. |
| `StockQuote.volume`, `week52High`, `week52Low`, `dividendYield`, `movingAverage200Day` | `number \| null` | `?: number \| null` | The same as the row above. |

## 0.83.0

### Added

- `HoldersResponse`, the return type of `institutional.getHolders()`: the preview envelope over
  `TickerHolders` plus three envelope fields saying how the ticker you passed resolved.
  `requestedTicker` is that ticker, trimmed and upper-cased; `resolution` is `exact`, `spelling`,
  `share_class` or `rename`; `storedTicker` is the raw 13F key the quarter's filings are recorded
  under, a lookup key rather than one for display or joins (read the security answered for at
  `data.ticker`). `HoldersResponse` extends `PreviewResponse<TickerHolders>`, so code typed
  against the old return type still compiles. The holders history route does not send these
  fields, and its type is unchanged.
- `week: "last"` on `calendar.getEarnings()` (`GetEarningsCalendarOptions`): the seven days before
  the current week.
- CLI: `sentisense earnings --week last`.

### Fixed

- `StockSentiment` and `StockQuote` descriptions say what the API sends. On a sentiment reading,
  `sentisenseScore` and `latestDirection` are `null` until the day's first reading lands,
  mid-morning US Eastern, and `mentions` is `null` when there is no daily bucket; never read
  `null` as a Score of 0, and use the 30-day fields (`sentisenseScoreAvg30d`, `scoreLabel`,
  `direction`) for a figure that is always present. On a stock quote, a field with no value is
  left out of the body rather than sent as `null`, which is what a fund's stock quote shows for
  market cap, P/E and EPS. Test these fields with `== null`, which covers both. Descriptions
  only, no type changes.
- `StockQuote.epsTTM` and `reportedCurrency` describe a foreign filer correctly: its EPS is served
  in the currency `reportedCurrency` names, not necessarily US dollars, and only `peRatio` is left
  out. `reportedCurrency` said both were omitted.
- `institutional.getBondFlows()` and `getOptionFlows()` describe the list correctly: up to 50
  rows, largest by value first, with no paging, so a quarter with fewer rows returns fewer and one
  with more stops at 50. On a free preview `totalCount` is the length of that capped list, so it
  never exceeds 50. They said a PRO key received the full list.
- `entityMetrics.getSlices()` says what it returns today: only the entity's type marker,
  `[{ dimension: "type", values: ["root"] }]`, for every entity and metric. To break a metric down
  by source, pass `"source"` to `getDistribution()`. The README line changed with it.
- CLI: `sentisense options` help says that `--limit` and `--etfs` choose what the plain view
  prints and do not trim `--json`, which prints the whole API response: for the Radar, both boards
  and every served row. A ticker's dossier prints one line naming the scales of its readings; the
  readings print as before. The `--session` examples name a session with stored intraday history.
- CLI: when `sentisense insights` prints only part of the list, the footer names both numbers:
  "Showing 8 of 18 signals." The footer is unchanged when nothing is cut.

## 0.82.0

### Added

- `marketMood.getSentimentSectors()`: the per-sector sentiment rollup, each GICS sector read
  against the market's own tone (`SentimentSectors`, `SentimentSectorRow`, `SentimentStockRef`).
- `marketMood.getSentimentBreadth()`: each day's share of covered stocks leaning bullish, neutral
  or bearish; `latest` is the newest entry of `series` (`SentimentBreadth`,
  `SentimentBreadthBucket`).
- `calendar.list()`: the calendars the API serves and their paths (`CalendarListResponse`,
  `CalendarListing`). It does not count against the monthly quota.
- `institutional.getBondFlows(reportDate)`: convertible bond positions from 13F filings for a
  quarter, grouped by issuer, in the preview envelope (`InstitutionalBondFlow`). `bondTickers` is
  one comma-separated string; `companyName` is `null` when no name is on record.
- `institutional.getOptionFlows(reportDate)`: the call and put positions institutions report on
  13F for a quarter, by stock, in the preview envelope (`InstitutionalOptionFlow`). These are 13F
  holdings, not the options analytics under `options` and `stocks.getOptions*`. `companyName` is
  `null` when no name is on record.
- `entityMetrics.getSlices(symbol, metricType)`: the dimensions and values a metric breaks down by
  (`MetricSlice`).

### Changed

- `TickerHolders.ticker` and `HoldersHistory.ticker` now describe what they hold: the security
  answered for, per share class, in SentiSense's spelling, which can differ from the ticker
  requested (a recognized former ticker gives the company's current one). Descriptions only, no
  type changes.

## 0.81.0

### Added

- `dossierAllowance` on the preview envelope (`PreviewResponse`), typed as the new
  `DossierAllowance` (`limit`, `remaining`, `resetsAt`, the last in Unix epoch seconds). When
  available, the options summary sends it to a free key, on full dossiers, headline previews and
  sample-company dossiers alike: how many full dossiers the account has left this calendar
  month, and when the count resets. A dossier can arrive without it, so it is optional. It is
  absent on a PRO key, a delisted ticker and a summary with no snapshot. The SDK already passed
  it through; this declares it.
- CLI: `sentisense options` with no ticker prints the options Radar: the session's aggregates,
  the ranked stock board and the session highlights. `--etfs` shows the ETF board instead, and
  `--limit N` sets the rows printed (default 15). A free key's cut is said, with both counts. An
  empty ticker argument, such as an unset `"$TICKER"`, is still a usage error.
- CLI: `sentisense options <ticker> --history [--window 1y|2y|5y]` prints the ticker's daily
  sessions, newest first (default 20, `--limit` changes it), and names the window it was served.
  `--window` implies `--history`.
- CLI: `sentisense options <ticker> --full` also prints the open interest follow-up on the
  unusual contracts, the expiry's open interest totals and the open interest at max pain, three
  more percentiles, and the 5 and 20 session expected moves. Every dossier now marks a delisted
  ticker, dated by its own `asOf`, and on a free key prints the allowance line when the API sends
  one. `--json` is unchanged.

### Fixed

- CLI: fractional strikes now print in full in `sentisense options`, in the unusual contracts,
  the walls and max pain: a 227.5 strike printed as 228 before. Whole strikes print as they did.

### Changed

- Several descriptions were corrected to match the API reference: the open interest timing on
  `callOi`, `putOi` and `pcOi`; the expiry the volatility and skew readings use; how `premium`,
  `notionalVol` and `maxUnusualPremium` are valued; `cycles` and `missingCycles` on the intraday
  history; and the free cut of the options overview. The CLI's sentence for a missing intraday
  cycle changed with them. No type changes.

## 0.80.0

### Added

- Earnings calendar rows carry the conference call time and webcast link: `callTime` (an ISO 8601
  date-time with the UTC offset, not epoch seconds; it can fall on the day after `earningsDate`) and
  `webcastUrl` on `EarningsEvent`. Both are `null` unless the company has confirmed the date and
  announced them. This includes the `latestReported` row.

## 0.79.0

### Added

- `afterHoursReactionPct` on ranked reported earnings rows (`RankedReportedEarnings`): the
  extended-hours move in signed percent against the report day's regular close, present on the
  night of an after-the-close report while the row carries neither `movePct` nor
  `liveReactionPct`. A type for a documented field the API already sent: no call, response or CLI
  output changes.

### Changed

- `companyName` and `earningsTime` on ranked upcoming earnings rows (`RankedUpcomingEarnings`) are
  typed optional, as the API docs describe them: the API leaves out a field it has no value for.
  Code that reads them without a check now gets a type error where it could get `undefined` at
  runtime before.
- `Fundamentals.timeframe` is typed optional and marked deprecated: a statement period never
  carried it. `FundamentalsHistory.timeframe` is unchanged.

## 0.78.1

### Removed

- `id` and `clusterId` on the `Story` type, added in 0.78.0. A story's id is typed once, at
  `story.cluster.id`, as in 0.77.0 and earlier; pass it to `documents.getStoryDetail()`. Types
  only: no call, response or CLI output changes.

## 0.78.0

### Added

- `stocks.getFundamentalsHistory(ticker, { timeframe, limit })`: up to 40 quarters or 20 years of
  full statements, newest first, as `FundamentalsHistory` (`ticker`, `timeframe`, `count`,
  `reason`, `periods`). Each period is the `Fundamentals` object, with the trailing-twelve-month,
  price-ratio and market fields null. A ticker with no statements resolves with an empty
  `periods` and a `reason`.
- `Fundamentals` gains four optional provenance fields, present only on a period served from an
  SEC-backed record and absent on every other: `source` (`"SEC"`, `"PROVIDER"` or `"CURATED"`),
  `sourceRef` (the SEC accession number of the newest filing behind the period), `secFiled` (its
  ISO filing date) and `lineSources`, the lines read from the filing keyed by field name, each a
  `FundamentalsLineSource` (`source`, `accession`, `filed`). A line not listed came from the data
  provider.
- `entityMetrics.getDistribution()` accepts `startTime` and `endTime` (epoch milliseconds) and
  sends them. Without them the API's 7-day default applies, as before.
- Errors keep the parsed response body as `error.body` (an `ErrorBody`), so a 404's
  `suggestions` and `coverage` block (`coverage.didYouMean`, `coverage.coveredTickersUrl`), a
  free key's 429 `upgrade` block and a fund's `seeInstead` are readable. `undefined` when the body
  was not a JSON object or there was no response. Every error constructor takes `body` as an
  optional last argument; existing calls compile and behave as before.
- Types for documented fields the API already sent: `id` and `clusterId` on `Story` (both the
  cluster id), `seeInstead` on `StockQuote`, `companyName` and `betaNotice` on ratings,
  `latestReported` on a ticker-filtered `calendar.getEarnings()`, `surpriseFlag` on ranked
  reported earnings rows, `sentisenseScoreThinSample` and `sentisenseScoreAvg30dThinSample` on
  `StockSentiment`, and `sentiSenseScore7DThinSample` and `sentiSenseScore1MThinSample` on
  `ScreenerRow`. New exported types: `FundamentalsHistory`, `FundamentalsLineSource`,
  `GetFundamentalsHistoryOptions`, `ErrorBody`.

### Changed

- `sentisense quote` on a fund shows the fund quote again (AUM, expense ratio, NAV) by following
  the stock quote's `seeInstead`, and `--json` prints the fund quote response. If the fund quote
  fails, the stock quote is printed with a note on stderr.
- `sentisense quote A B C` with a ticker that fails prints the others, names the failed one on
  stderr and exits with its code (4 for an unknown symbol). Under `--json` the failed ticker is
  left out of the keyed object. A single ticker behaves as before.
- `sentisense help` for `sentiment`, `analysts`, `analyst` and `quote` names the keys of the
  object `--json` prints where it combines more than one response. The JSON itself is unchanged.

## 0.77.0

### Added

- `AnalystAction` rows from `analyst.actions()` and `analyst.marketActivity()` gain optional
  `priceTarget`, the price target the firm stated with the action, and `priorPriceTarget`, the
  target it moved from. Each is `null` when the firm stated none or the row is not covered, never
  zero; `priorPriceTarget` is also `null` when the firm kept its target unchanged. Both are PRO:
  free preview rows carry `null` for both. Rows dated before a split of the ticker carry `null`
  for both on `analyst.actions()`. Both are optional because older responses lack them; existing
  code compiles and behaves as before.
- `sentisense analysts <ticker>` prints a TARGET column on the rating changes: `$400 to $200`
  when the firm moved its target, the target alone when there is no prior, blank when there is
  none. `--json` carries the two fields as received.

## 0.76.0

### Added

- `stocks.getEtfs(ticker, { limit })`: the ETFs SentiSense tracks that hold a stock, heaviest
  weight first, as `EtfMembership[]` (`etfTicker`, `etfName`, `weightPct`, `asOfDate`).
  `weightPct` is a percentage (0 to 100), combined across share classes for a company with
  several; `asOfDate` is an ISO date, per fund, and may be absent. `limit` caps the rows; omit
  it for all of them. A ticker no tracked fund holds resolves to `[]`. It resolves to a bare
  array on every tier. `EtfMembership` and `GetStockEtfsOptions` are exported from the package.

## 0.75.1

### Changed

- `sentisense init` prints one command to run next, right after the key:
  `npx sentisense sentiment TSLA --api-key <key>`. Tesla is a sample company, so a temporary key
  gets its full sentiment reading. `init --json` carries the same line as `starterCommand`.
  Nothing is written to disk, and a run that finds a key already configured prints no command.

## 0.75.0

### Added

- `trackers.get(trackerId, params?)` accepts an optional `filter`, an object such as
  `{ state: "TX", category: "local" }` or the wire string `"state:TX,category:local"`, to narrow
  a tracker that declares filters. An unknown key or value throws `APIError` with `status: 400`
  and `code: "invalid_filter"`. `params` is now typed as `TrackerGetParams` (`scope`,
  `category`, `filter`, plus any other key); existing calls compile and behave as before.
- `TrackerListing` gains optional `filters`: a list of `TrackerFilter` (`key`, `values`), absent
  on a tracker with no filters.
- `TrackerTableRow` gains optional `ticker`, `endsDate` (ISO date) and `statesNamed`, and an
  index signature, so other named cells such as the `market-heatmap` columns are readable as
  `unknown` without a cast.
- New exported types `TrackerFilter` and `TrackerGetParams`, and the helper
  `serializeTrackerFilter` on the trackers resource module.

## 0.74.0

### Added

- `institutional.getInstitutionHistory(slugOrCik, { quarters, tickers })`: an institution's 13F
  book filing by filing, newest first, as `PreviewResponse<InstitutionHistory>`. Each
  `InstitutionHistoryQuarter` carries the reported value, positions held and top-10
  concentration, and, when the filing compares with the quarter before, the position counts and
  the estimated dollars bought, trimmed and exited (absent otherwise, never zero);
  `priceEffectUsd` is the remainder after `netFlowUsd`, mostly price moves. `tickers`
  accepts an array and adds `positions`: shares and value per filing for each ticker.
- `institutional.getInstitutionDetail(slugOrCik, options?)` accepts optional `limit`, `offset`,
  `sortBy`, `sortDir`, `changeType`, `q` and `minWeight` to page, sort and filter the holdings.
  `changeType` also accepts `"HELD"` (every position still held, whatever its change); values
  combine as a union.
  Calls without `options` are unchanged, and the return type stays `Promise<unknown>`.
- `InstitutionDetail` gains `priorTotalValueUsd`, `priorPositionsHeld`, `matchTotals`,
  `comparisonStatus` and `comparisonReportDate`. New `InstitutionHolding` (`priorValueUsd`,
  `priorPortfolioWeight`, `estimatedFlowUsd`) and `InstitutionMatchTotals` types describe a holding
  row and the filtered-set totals; `holdings` is now typed as `InstitutionHolding[]`, which
  keeps an index signature so existing field reads still compile. Every new field is optional
  and absent when it does not apply.

## 0.73.0

### Added

- CLI `kpis` command for company KPIs from earnings filings. `sentisense kpis TSLA` prints one
  row per series with its latest period, value and unit, and the change from the same period a
  year earlier, computed from that series' own values (percent series change in points).
  Discontinued series are hidden unless `--full`. `--series ID` prints one series' periods,
  newest first; `--types` lists the series without values on any key; `--coverage` lists the
  covered tickers and marks the sample companies. On a free key, a company outside the sample
  companies returns its metadata only, and the command says so and exits 0. `--json` prints the
  response untouched.

## 0.72.1

### Fixed

- The CLI's plain-text output now names the sample companies. A free key's full answer says the
  ticker is a sample company, and a preview lists the sample companies from
  `upgrade.sampleTickers`. PRO output and `--json` are unchanged.
- CLI help no longer says a free key is limited on every ticker: `insiders`, `analysts`,
  `insights`, `congress`, `earnings` and `options` name the sample company exception.

## 0.72.0

### Added

- `PreviewResponse` gains an optional `sampleCompany`: `true` when a free key received full
  data because the ticker is one of the sample companies, absent otherwise. It never marks
  placeholder data.
- `UpgradeHint` gains an optional `sampleTickers`, the list of sample companies whose full data
  a free key can read. Sent on a `PRO_REQUIRED` preview only.
- KPI coverage rows gain an optional `sampleCompany`, `true` on the sample companies.

## 0.71.0

### Added

- `EarningsEvent` (rows of `calendar.getEarnings()`) gains five optional fields:
  `estimatedRevenue` (consensus revenue), `actualEps` and `actualRevenue`
  (null until the company reports), and `epsSurprisePct` and `revenueSurprisePct`
  (`(actual - estimate) / abs(estimate) * 100`, rounded to two decimals; null when either side is
  missing or the estimate is 0). A recent row now tells you whether the company beat.
- `EarningsEvent.epsBasis`: `"gaap"` when `actualEps` equals the company's filed GAAP EPS for
  the quarter, `"adjusted"` when it is the company's adjusted figure, `"unknown"` when the
  quarter's statement is not filed yet or the gap is too small to tell; null until the company reports. A surprise is only like
  for like when the estimate and the actual share a basis, so show the label next to it.

## 0.70.0

### Added

- `MetricType` adds four App Store metrics for `entityMetrics.getMetrics`, all daily series for
  product entities that have an app (pass an entity slug such as `"Instagram"`, not a ticker):
  `app_review_count` (new written reviews) and `app_rating` (their average stars, 1 to 5), and
  `app_all_ratings_count` (all new ratings, star-only and written together) and
  `app_all_ratings_avg` (their average stars). Written reviews are a small share of all ratings
  and skew lower. The two all-ratings series have no point on a day with no net new ratings or
  when the store's totals fell; over a range, weight each day's average by the count.

## 0.69.0

### Added

- `institutional.getHoldersHistory(ticker, { quarters })` returns one stock's institutional
  ownership quarter by quarter, newest first (12 quarters by default, up to 20; free keys see
  the newest four), typed as `PreviewResponse<HoldersHistory>`.
- New `ShareClass` type (`ticker`, `primary`). `StockProfile.shareClasses` lists every
  separately listed class of a multi-class company, primary first (`BRK.B` then `BRK.A`), the
  same whichever class you request. `StockDetail.shareClasses` carries the same list on the
  primary class's row of `stocks.listDetailed()` and `stocks.listPopularDetailed()`. Both are
  absent otherwise.
- `AnalystEstimatesResponse.ticker`: the listing the per-share figures are quoted for
  (`BRK-A` answers `BRK.B`, `GOOG` answers `GOOGL`). Optional, absent on older responses.
- `earnings.getSummaries()` now returns `EarningsSummariesResponse`, which extends
  `PreviewResponse<EarningsQuarter[]>` with the optional envelope `ticker` (the same meaning).
  It stays assignable to `PreviewResponse<EarningsQuarter[]>`, so existing annotations compile.

## 0.68.0

### Added

- The client reads the `SENTISENSE_API_KEY` environment variable when `apiKey` is omitted or
  empty. An explicit key always wins, runtimes without `process` are unaffected, and `apiKey: null`
  sends no key. A 401 or 403 on a request sent without a key now names the variable and
  the get-api-key URL.

## 0.67.0

### Added

- `Quarter` types `ownershipEligible` and `ownershipEligibleAt` (the New York calendar day
  after the effective SEC filing deadline), next to `pending`. The `pending` description now
  says it stays true through the effective deadline day, rolled past weekends and federal
  holidays.
- `TickerHolders`, the payload of `institutional.getHolders`, types the fields the API already
  returns: `selection` (how the quarter was chosen), `earlyFilersStatus` and `earlyFilers` (a
  newer still-filing quarter, reported beside the roster rather than inside it),
  `notableHolders` and `notableHoldersScope`, `comparisonReportDate` and a summary
  `comparisonStatus`. `Holder` types its own per-row `comparisonStatus`. New exported types:
  `OwnershipSelection`, `EarlyFilers`, `NotableHolder` and `HolderComparisonStatus`.
- `institutional.getHolders(ticker, reportDate?, options?)` takes `reportDate` as optional.
  Omit it, or pass `undefined` ahead of `options`, and the request carries no date, so the
  server serves the ticker's latest settled quarter (echoed in `data.reportDate`, with
  `data.selection.mode` set to `DEFAULT`) and reports any newer still-filing quarter in
  `data.earlyFilers`. Existing calls with a date behave as before.
- `OptionsOiWalls` types `totalCallOi` and `totalPutOi` (each side's open interest summed
  across every strike of the expiry) and, when present, `maxPainCallOi` and `maxPainPutOi`
  (the open interest at the `maxPain` strike, even when that strike is not a wall, `0` when
  a side has none there). All four are omitted on snapshots built before they existed.

## 0.66.0

### Added

- CLI: `sentisense init` gets a temporary free key with no signup and no prompts, and prints it
  as `SENTISENSE_API_KEY=<key>` with a link to keep that same key on an account; the link keeps
  working for about two weeks, after the key itself has stopped. It writes nothing into the
  project. When a key is already configured it says so and makes no new one; `--new` asks for a
  fresh one anyway. The request carries a random per-install id (stored as `install-id` in the
  CLI's config directory) so per-machine limits apply to this machine rather than its whole
  network. `--json` returns the key, link, expiry and limits.

### Changed

- A 429 with `code: "key_limit_reached"` (a temporary key's daily or total allowance) is thrown on
  the first response without retrying, like `quota_exceeded`. The CLI's message for it, and for
  `key_expired` and `key_not_kept`, says how to keep the key instead of suggesting a wait.
- `post()` takes optional extra request headers. They never replace the key, content type or
  User-Agent.

### Changed (server side, no SDK code change)

- `institutional.getHolders` now returns the roster of the share class you ask for:
  `getHolders("GOOG")` returns Alphabet's Class C holders (it used to return the Class A roster),
  and `BRK.A` and `Z` return their own classes. A renamed company's former ticker resolves to its
  current one, including quarters filed under the old symbol. The raw holders response now also
  carries `requestedTicker`, `resolvedTicker`, `resolution` (`exact`, `spelling`, `share_class`,
  `rename`) and `storedTicker`.

## 0.65.0

### Added

- Optional end-of-day options readings on `ScreenerRow` and `EtfScreenerRow`, returned on
  every row by `screener.run` and `screener.runEtfs`: `ivRank1y`, `pcVol`, `pcVolPctl1y`,
  `skew25dPctl1y`, `optionsInterestScore`, `maxUnusualPremium` and `expectedMove20d`, plus
  `optionsAsOf`, the ISO date of the session they come from. `expectedMove20d` is a fraction
  of price (`0.2` is 20%), the same number as on the options endpoints. Each is `null` when the
  ticker has no reading. The matching field names (`IV_RANK_1Y`, `PC_VOL`, `PC_VOL_PCTL_1Y`,
  `SKEW_25D_PCTL_1Y`, `OPTIONS_INTEREST_SCORE`, `MAX_UNUSUAL_PREMIUM`, `EXPECTED_MOVE_20D`) come
  from `screener.fields()` like every other field.

## 0.64.0

### Added

- `client.stocks.getOptionsIntradayHistory(ticker, { session })`, returning
  `PreviewResponse<OptionsIntradayHistory | null>`: one ticker's numbers at every 15-minute
  cycle of one session's intraday options board, oldest first. `OptionsIntradayHistory`
  carries `ticker`, `session`, `live`, `delayMinutes`, `cycles`, optional `missingCycles` and
  `series`; each `OptionsIntradayPoint` carries `cycle`, `asOf` (epoch seconds), `asOfEt`,
  `callVol`, `putVol`, optional `pcVol`, `unusualCount`, optional `maxPremiumPctl1y` and
  optional `atmIv`. PRO keys only: a FREE key receives a `PRO_REQUIRED` preview with
  `data: null`. No data is an empty `series`; a malformed or future `session` rejects with
  `code: "invalid_session"`.
- CLI: `sentisense options <ticker> --intraday` prints that series as a table, and
  `--session YYYY-MM-DD` picks the day (it implies `--intraday`).
- Optional `intradayAsOf` (epoch seconds) and `intradayAsOfEt` (`"HH:mm ET"`) on
  `OptionsOverview`, the time of the intraday board behind `intradayActiveCount` and
  `intradayRanking`.
- Optional `priceAsOf` (epoch milliseconds, `null` when unknown) and the SentiSense Rating
  fields `ratingLetter`, `ratingScore` and `ratingPercentile` on `ScreenerRow`.
- Optional headline preview fields on `OptionsSummary`: `ivRank1y`, `atmIv`,
  `expectedMove1d`, `pcVol`, `pcVolPctl1y` and `maxPain`, the flat readings a FREE key
  receives once its monthly dossiers are spent. Absent on a full dossier.

### Fixed

- CLI: `sentisense options <ticker>` on a headline preview now prints its IV rank, put/call
  ratio, ATM IV, expected move and max pain instead of `n/a` for each.

## 0.63.1

### Fixed

- CLI: a `429` with error code `quota_exceeded` (the monthly request allowance) no longer tells
  the caller to wait 60 seconds. It says the free monthly allowance resets at the start of next
  month and links the pricing page. The per-minute limit keeps the wait advice. Exit code `5`
  is unchanged for both.
- Client: a `429` with error code `quota_exceeded` is no longer retried. It has no
  `Retry-After` and does not clear until the allowance resets, so the default three retries
  used to hold the call for about three minutes before throwing. It now throws
  `RateLimitError` on the first response, with the server's message (which says when the
  allowance resets) and `code: "quota_exceeded"`. The per-minute `rate_limit_exceeded` 429
  is still retried after `Retry-After`. A `429` whose body cannot be read keeps the old
  behavior.

## 0.63.0

- Docs: graph `cap` limits non-root nodes with the root included in addition; product-family `family` is the parent product's slug, joined to `nodes[].slug` for its label.

### Added

- Optional `listingStatus` and `delistedDate` on `OptionsSummary`. `DELISTED` marks
  a frozen last dossier; the ISO date can be absent when unknown. Listed and pending
  symbols omit both fields.
- Optional product `category` on `GraphNode` and nullable `surprisePct` on
  `AnalystEarningsSurprise`. `surprisePct` is the signed true percent rounded half-up
  to two decimals; the legacy `surprisePercent` fraction is unchanged.
- Exported all-optional `InstitutionDetail`, including `positionsHeld`, the full
  portfolio count excluding sold-out positions. `getInstitutionDetail` retains
  `Promise<unknown>`; callers can opt in with `PreviewResponse<InstitutionDetail>`.
- Earnings summaries already support optional envelope `totalCount`; it now counts
  indexed quarters on PRO as well as FREE. Returned rows can be fewer when a body is
  unavailable or the request is limited. Existing method signatures are unchanged.

## 0.62.0

### Added

- **`etfs.quote(ticker)`**, the quote snapshot for an ETF (`GET /api/v1/etfs/{ticker}/quote`):
  price, change, day and 52-week range, volume, dividend yield, plus the fund facts `aum`
  (USD), `expenseRatio` (a fraction), `nav` and `inceptionDate`. Fields the API cannot fill
  are left out of the response rather than sent as `null`. `timestamp` and `priceAsOf` are
  epoch milliseconds. New exported type: `EtfQuote`. `ExtendedHoursInfo` is now exported too.
- **`stocks.getGraph(ticker, { depth, cap })`**, the company knowledge graph around a stock:
  nodes, typed edges with their `properties`, nodes grouped by role (people, products,
  product families, peers, ...) and counts. Every identifier is a slug, the same handle the
  metric and document endpoints take. New exported types: `StockGraph`, `GraphNode`,
  `GraphEdge`, `GraphGroups`, `GraphProductFamily`, `GraphCounts`, `GetStockGraphOptions`.
- An optional `{ limit }` on `stocks.getShortInterest()` (server default 24 settlement dates)
  and `stocks.getShortVolume()` (server default 90 trading days). New exported types:
  `GetShortInterestOptions`, `GetShortVolumeOptions`.
- Typed fields, type-only, no runtime change:
  - `ShortInterest`: `dataPoints` (`ShortInterestDataPoint`: `shortInterest`, `daysToCover`,
    `avgDailyVolume`, `settlementDate`) and `count`. `ShortVolume`: `dataPoints`
    (`ShortVolumeDataPoint`: `shortVolume`, `totalVolume`, `shortVolumeRatio` in percentage
    points, `date`) and `count`. Both newest first. `FloatInfo`: `freeFloat`,
    `freeFloatPercent` (percentage points) and `effectiveDate`.
  - `AnalystEstimate`: `periodLabel`, `periodType` (`AnalystEstimatePeriodType`),
    `estimateLow`, `estimateMean`, `estimateHigh`, `numberOfAnalysts`.
    `AnalystEarningsSurprise`: `periodLabel`, `reportDate`, `estimateEps`, `actualEps`,
    `surprisePercent`, which the API sends as a fraction rounded to 2 decimals (0.07 = 7%),
    despite the name.
  - `StockEntity` and `KBEntity`: `id`, `displayName`, `type`, `relatedStock`, `urlSlug`,
    `title`, `category`, `iconUrl`, `appId`.
- CLI: `sentisense quote` answers an ETF symbol from the ETF quote, showing AUM, expense
  ratio and NAV in place of market cap, P/E and EPS. Commands that verify a symbol after an
  empty result now count an ETF as a known symbol.

### Fixed

- `AnalystNote.analyst` is typed as `AnalystRef` (`{ slug, name }`), a new exported type. The
  API has always sent an object there, so code that treated it as a string was already
  receiving an object at runtime.
- CLI: `sentisense analysts <ticker> --coverage` matches a firm's latest note to the right
  named analyst on the desk.

### Deprecated

- `StockEntity.entityId`, `StockEntity.name`, `KBEntity.entityId` and `KBEntity.name` were
  never sent by the API. Read `displayName` for the name and refer to the entity by
  `urlSlug`. The fields stay in the types for compatibility.
- The entity `id` is not a stable public identifier. Use `urlSlug` to refer to an entity.

## 0.61.0

### Added

- Typed intraday session fields on options responses. `OptionsSummary` gains
  `intradayFlow` (`OptionsIntradayFlow`: `unusualCount`, `firstSeenEt`, `firstSeenAt`,
  `flowPctl1y`, `asOfEt`, `asOf`, `live`, `delayMinutes`), `largePrintCount`,
  `largestPrintPctl` and `capabilities`. `OptionsOverview` gains `intradayActiveCount`,
  `intradayRanking` and `capabilities`, plus `builtAt`, `highlightPolicy` and
  `etfHighlightPolicy`. New exported types: `OptionsIntradayFlow`, `OptionsCapabilities`,
  `OptionsIntradayBoardCapability`.
- `maxUnusualPremiumEx0dte` and `unusualOi` (`OptionsOiFollowUp[]`) on daily aggregates.
  New exported type: `OptionsOiFollowUp`.

## 0.60.0

### Fixed

- `marketMood.get()` now accepts `{ days }` and sends it as the `days` query parameter,
  so `marketMood.get({ days: 30 })` returns 30 days of history. It previously took no
  arguments and silently dropped the option, returning the default 180 days. Calling it
  with no arguments behaves as before. New exported type: `MarketMoodOptions`.

## 0.59.0

### Added

- Typed open-interest follow-up fields on unusual options contracts,
  `maxUnusualPremium` on daily aggregates, and `unusualPremiumPctl1y` in context.
- `OptionsHighlight` and stock/ETF session highlight arrays on options overviews.

## 0.58.0

### Added

- **`epsBasisRepair`** on `Fundamentals` rows, typed. For a small list of named issuers whose
  provider restated share counts for a split but left older rows' EPS on the pre-split basis,
  the EPS on those rows is divided by the split ratio so it agrees with the share count beside
  it, and the row says so: `fields` names what changed, `multiplier` is the factor applied
  (divide by it to recover the provider's figure), and `splitExecutionDates` lists the splits
  involved. Share counts and net income are never changed. `null` means no repair was applied
  to that row, not that the row is known to be on one basis. The marker describes per-period
  EPS only; trailing figures such as `epsTTM` are untouched.
- **`adjusted`** on chart bars from `stocks.getChart`, always `true`: every bar is restated to
  the stock's current share basis, so volume on old bars of a heavily split stock can read
  many times the raw prints of the day. Prices through `5Y` are split-adjusted; `10Y` and
  `MAX` are split- and dividend-adjusted.

## 0.57.0

### Added

- **`documents.searchStories({ query, days, limit })`**, a free-text search across the
  AI-curated stories. The query is parsed like `documents.search`: explicit entity ids first,
  then entities recognised in the text, then the remaining words as keywords that must all
  appear in the story's own title or summary. Rows come back newest first in the same `Story`
  shape `getStories` returns, so an `id` can go straight to `getStoryDetail`. `days` accepts 1
  to 30 and defaults to 7 (stories older than 30 days are archived), `limit` defaults to 20 and
  is capped at 50, and a blank query is rejected with a 400. The new `SearchStoriesOptions`
  type is exported.

## 0.56.0

### Added

- **Earnings and share-count fields on `Fundamentals`.** `epsBasic`, `epsDiluted`,
  `bottomLineNetIncome`, `weightedAverageSharesBasic` and `weightedAverageSharesDiluted` are
  now typed, each documenting its basis and its null behaviour. `epsBasic` and `epsDiluted`
  name their basis explicitly, unlike `eps`, whose basis depends on the source that served
  the row.

### Deprecated

- **`sharesOutstanding` stops being populated on 2026-12-15.** It is not a period-end share
  count despite its name, and it carried different meanings on different rows, so it is being
  retired rather than redefined. Migrate to `weightedAverageSharesDiluted` or
  `weightedAverageSharesBasic` and handle null. Reading diluted with a fallback to basic
  reproduces the statement-history form of the old field.

### Note

- These fields are reported independently by the data provider and are not expected to
  reconcile arithmetically: dividing an income figure by a share count does not reproduce a
  reported EPS.
- Server-side, `epsDiluted` now carries a value on statement-history rows where it was
  previously null on most tickers (a binding defect, not missing provider data). Where the
  latest-period response derives trailing EPS and P/E from it, those can now populate where
  they were null, and a valuation that picks its EPS basis from the newest quarter can now
  select the diluted series.


## 0.55.0

### Added

- **`earnings.getReactions(ticker)`.** Up to twelve measured post-report session moves
  as a direct `EarningsReactionsResponse`. Each row keeps its required, nullable `timing`
  field so inferred sessions remain distinguishable.
- **`earnings.getStatistics({ window })`.** Typed market-wide outcome counts, reaction
  rates, coverage, trailing baseline, deviations, and calculation thresholds. It uses the
  preview envelope, while every API key receives the full `EarningsStatistics` body.
- **`earnings.getRanked(options)`.** Separate recently reported and upcoming rankings.
  PRO keys receive the full `RankedEarnings` body; FREE keys receive the first three rows
  in each section with `totalInWindow` intact. Optional row fields tolerate omission.

## 0.54.0

### Added

- **Expected move on the options aggregate.** `OptionsAggregate` and `OptionsOverviewRow` gain
  six optional fields, all fractions of price over 1, 5 and 20 trading sessions (252 per year).
  `expectedMove1s1d`, `expectedMove1s5d` and `expectedMove1s20d` are the one-sigma industry
  convention, `atmIv * Math.sqrt(h / 252)`, with no calibration applied. `expectedMove1d`,
  `expectedMove5d` and `expectedMove20d` apply the same formula with an empirical scale (1.48 at
  one session, 1.56 at five and twenty) fit on SentiSense's own stored option history, giving a
  90% range whose measured out-of-sample coverage runs 90.4% to 91.4%. Read that coverage as a
  measured historical rate rather than a guarantee: the fields describe what the option chain
  implies today against the ticker's own past, and carry no direction and no price target.
  They ride on the daily aggregate, so they read the same from `stocks.getOptionsSummary()`'s
  `latest`, every row of `stocks.getOptionsHistory()`, and both boards of `options.getOverview()`.
- **`sentisense options <ticker>`** prints the calibrated one-session range next to ATM IV.
- **`InsiderTrade.securityBasis`**, set when a Form 4 was filed in a security other than the
  listed US share (for example a foreign issuer's ordinary shares); on those rows `pricePerShare`
  is `null` rather than a converted number.
- **ETF holding venue fields.** `EtfHolding` gains `exchange`, `localTicker` and `linkedTicker`.
  For holdings listed outside the US, `ticker` is the local symbol on `exchange`; resolve to a
  SentiSense stock only through `linkedTicker`, which is `null` when there is no US listing.
- **`upgrade` on preview envelopes.** Present only when `isPreview` is true, it describes how to
  lift the gate so an agent has something concrete to relay.
- **`technicals` on `RatingDimensionKey`.** The SentiSense Rating gains a seventh dimension:
  where the price sits versus its own history, from its distance to its 200-day and 50-day
  averages, its twelve-month path, and how calm or violent its recent sessions have been, with
  calmer ranking higher. Its `raw` is the distance from the 200-day average in percent. It reads
  the current trend state and forecasts nothing. `dimensions` therefore carries seven rows rather
  than six, in the same fixed order with the new one last, and the dimension weights become 20
  percent each for crowd sentiment and smart money and 12 percent for each of the other five.
  Both coverage counts move up by one so they keep their meaning: a stock is rated at four of
  seven dimensions, and thin coverage is charged below six of seven. `methodologyVersion` on
  rows computed under the new method reads `2026.09-v2`; earlier rows keep the version they
  were computed under.

### Fixed

- **Documentation: the README now names every method that returns the preview envelope** (33, grouped by namespace and pinned to the source by a test, where the old list named 8), and corrects the options-dossier note: an uncovered ticker arrives as `data: null` inside the envelope, so the response object itself is always truthy.

## 0.53.0

### Added

- **Story provenance on the cluster.** `StoryCluster` gains `storySource` and `isLive`.
  `storySource` is `"ORIGINAL"` for an editorially authored SentiSense Original and
  `"AI"` for a pipeline-generated story; `isLive` is true while the story is still being
  revised as the event develops. Both are optional, so a response served before they
  shipped still typechecks and reads `undefined`, which means "not known" rather than
  `"AI"` or `false`.
- **`StoryTimelineEntry`**, exported. The story detail response carries a `timeline`
  array of dated updates, newest first and empty when a story has none, each with
  `publishedAt` (Unix milliseconds), `updateType` and markdown `content`.
  `getStoryDetail` still returns `unknown` and this type is for narrowing it yourself.
  `updateType` is left open past `"INITIAL"`, `"UPDATE"` and `"CORRECTION"`: an
  unrecognised label is served through rather than rejected.

## 0.52.0

### Added

- **`sentisense analysts <ticker> --coverage`.** Who covers a ticker, one row per firm:
  the analyst that firm last published under and the slug that addresses them, their latest
  price target and its date, and the firm's current rating and action. The header carries
  the whole-book counts and the `ratingBuckets` line (`buy`, `hold`, `sell`, `unrated`,
  `total`), which are counted before any free truncation, so the shown-of-total line and the
  buckets describe the full window even when the rows do not. `--days` sets the window,
  `--limit` trims the rows printed (the API returns the whole book either way) and `--full`
  prints all of them. `--json` is the coverage envelope untouched.
- **`sentisense analyst <slug>`.** One analyst: the firms they have published under with the
  window of notes at each, and their coverage book. `--calls` appends their price target
  notes, newest first, with `--limit` for the page size. It takes a slug, not a name, and a
  name is rejected before a request is spent with a pointer at where slugs come from, which
  is the coverage rows above. Every run prints that this is call history and not accuracy
  scoring: there is no hit rate, no ranking, and nothing in it rates the person.
- **`sentisense search <name>`.** Resolve a name, alias, ticker or slug to the entities we
  track, so a user who typed "Tesla" gets `TSLA` and the rest of a pipeline can carry on.
  Prints symbol, name, type and the slug the metric endpoints address an entity by, which is
  the only way to get one for a person, product or topic with no ticker. `--type` narrows to
  `person`, `company`, `product`, `organization`, `etf`, `topic` or `country`, `--limit` caps
  the matches. A query under 2 characters or an unknown `--type` is rejected before any
  request; a query that matches nothing exits 4, the same code an unknown symbol uses.
- **`client.kb.searchEntities(q, { type, limit })`** backs that command and is new to the
  SDK. It returns a bare `EntitySearchResult[]`, not a `PreviewResponse` envelope, and an
  empty array is the normal answer for a query that matches nothing. New type exports:
  `EntitySearchResult`, `EntitySearchType`, `SearchEntitiesOptions`.

Ranking on search is the API's own, and a company can sort below its own products: a bare
`search Tesla` puts several Tesla products above `Tesla, Inc.`. Pass `--type company` when
what you want is the issuer.

## 0.51.0

- **Renamed, breaking against 0.50.0.** `RatedStockRating` -> `StockRating`,
  `UnratedStockRating` -> `StockNotRated`, and the union `StockRating` ->
  `StockRatingResponse`, which is what `stocks.getRating` returns.
- `StockRating` gains `score`, `bucketLetter`, `riskConditions`, `riskAdjustments` and
  `penaltyPoints`, all optional. `score = percentile - sum(riskAdjustments.map((a) =>
  a.points))` and is what `letter` bands; `percentile` is unchanged. New `RiskAdjustment`
  and `RiskCondition` types; the `sentisense_rating` metric series carries the score.
- Use 0.51.0 instead of 0.50.0.

## 0.50.0

### Added

- **The SentiSense Rating, new to this SDK.** `client.stocks.getRating(ticker)` returns
  where a stock ranks against the other stocks rated that day: a letter, a percentile, the
  composite behind it, and the six dimensions the composite is blended from. It is a
  relative research signal for informational and educational purposes, not financial,
  investment or trading advice and not a recommendation about any security. Every response
  carries the wording to display alongside a grade in `disclaimer`.
  [Methodology](https://sentisense.ai/methodology/#sentisense-rating).
- Types exported from the package root: `StockRating`, `RatedStockRating`,
  `UnratedStockRating`, `RatingBase`, `RatingDimension`, `RatingDimensionKey`,
  `RatingSubLeg`, `RatingFlag` and `RatingNotRatedReason`. `StockRating` is a discriminated
  union on `rated`, so `if (rating.rated)` narrows to the graded fields and the `else`
  branch narrows to `reason`.
- `sentisense_rating` added to `MetricType`, which serves the daily history of a stock's
  percentile through `client.entityMetrics.getMetrics`. It is a time series only: there is
  no source breakdown, so `getDistribution` answers with an empty distribution for it.
- `examples/rating.ts` walks the whole shape: the grade, the dimensions with their legs,
  the flags, and the percentile history.
- `client.analyst.coverage()` now returns `ratingBuckets` next to `firmCount`: how many
  covering firms sit in each rating tier, as `buy`, `hold`, `sell`, `unrated` and `total`,
  typed by the new `AnalystRatingBuckets` export. Counted over the whole book before the
  free truncation, so `buy + hold + sell + unrated === total` and a free key reads the
  same numbers as a PRO one. `unrated` is a desk with no current rating on record, such as
  a price-target-only firm. It counts the firms in the coverage book, which is a different
  population from the `strongBuy` through `strongSell` survey figures on
  `client.analyst.consensus()`.

Two shapes to read rather than assume, both gated by tests. **Branch on `rated`.** A rated
stock carries `letter`, `percentile`, `composite`, `ratedCount` and `methodologyVersion`; an
unrated one carries `reason`, `dimensionsPresent` and `presentDimensions` instead. Having no
grade is a normal 200, not a 404: ETFs and tickers outside the swept universe answer that
way, and `reason` says which case it is. And `dimensions` always holds all six rows in a
fixed order, including the ones with no data, which arrive with `present` false and a `null`
percentile. Read `present` first and never substitute zero for a missing percentile: zero is
the bottom of the cross-section, absence is not a position on it.

### Fixed

- The metric type list in the README named `sentisense`, which is an accepted alias rather
  than the name the API echoes back. It now reads `sentisense_score`, matching the
  `MetricType` union.

## 0.49.0

### Added

- **Analyst coverage by name, new to this SDK.** `client.analyst.coverage(ticker)` answers
  "who covers this stock and what did they most recently say", grouped by firm and ordered
  by most recent activity. `client.analyst.profile(slug)` returns one analyst: the firms
  they have published under, the window of notes we hold at each, and their coverage book.
  `client.analyst.calls(slug, { limit, offset })` returns that analyst's price target
  notes, newest first and paged.
- The three surfaces link up: every named analyst on a coverage row carries the `slug` that
  addresses their profile and their calls, so a ticker is one call away from a person's full
  call history. An unknown slug throws `NotFoundError`, which keeps "we hold nothing from
  this analyst" distinguishable from "this analyst does not exist".
- Types for all of it, exported from the package root: `AnalystCoverage`,
  `AnalystCoverageFirm`, `AnalystCoverageAnalyst`, `AnalystNote`, `AnalystFirmRating`,
  `AnalystProfile`, `AnalystFirmTenure`, `AnalystCoverageBookEntry`, `AnalystCall`,
  `GetAnalystCoverageOptions`, `GetAnalystCallsOptions`.

Two coverage shapes to read rather than assume. A firm can cover a stock on rating actions
alone, with no price target: that row carries `noteCount: 0`, a `null` `latestNote` and a
populated `firmRating`. And a large, publisher-dependent share of notes name no individual
analyst, so a firm can appear with an empty `analysts` array and a non-zero `noteCount`.
Read `attributedNoteCount` and `unattributedNoteCount` off the response rather than
hardcoding a rate. On a FREE key the rows truncate to 5 firms but every response-level count
still describes the whole window.

## 0.48.0

### Added

- `EtfInfo.imageUrl`: the curated landscape card image for a fund, returned by the ETF
  listing. It is a wide presentation image rather than a square logo mark, so it suits a
  list row or a profile header. Null when a fund has no curated image.
- `StockProfile.imageUrl`: the same image on a tracked ETF ticker's profile. Distinct from
  `logoUrl` and `iconUrl`, which stay square branding marks.

### Fixed

- The exported `VERSION` constant had drifted behind `package.json` and reported `0.47.1`
  from the 0.47.2 release, so the version the client sent in its User-Agent understated the
  installed release. Both are back in step.

## 0.47.2

### Changed

- Copyright holder in `LICENSE` updated to the current legal entity. No code or API changes.

## 0.47.0

### Fixed

- **`stocks.listDetailed()` and `stocks.listPopularDetailed()` now carry the company names
  they promised.** The API returns `simpleName` ("Agilent") and `companyName` ("Agilent
  Technologies, Inc."), but `StockDetail` only declared a `name` field that the API has never
  sent, so every row read `undefined` and anything touching `.name` threw. `simpleName` and
  `companyName` are now declared, and `name` is filled from `simpleName` so existing code
  reads a name instead of crashing. `brandColor` and `socialDominance` were also already in
  the response and previously undeclared; both are now typed, and the new
  `StockSocialDominance` type is exported.

### Added

- **Options Intelligence, most of it new to the SDK.** `client.options.getOverview()` returns the
  market-wide radar, and `client.stocks.getOptionsHistory(ticker, { window })` returns a name's
  daily aggregates as a time series over `1y`, `2y` or `5y`. `client.stocks.getOptionsSummary` is
  unchanged.
- New exported types: `OptionsOverview`, `OptionsOverviewRow`, `OptionsHistory`,
  `OptionsHistoryWindow`, `GetOptionsHistoryOptions`.

Two behaviours worth knowing before you chart any of it. The radar's `rows` and `etfRows` are
separately-ranked boards and must not be merged, because every reading behind a row's score is a
percentile of that ticker's own history rather than of the board. And `getOptionsHistory` reports
an uncovered ticker as an empty `series`, not as the `null` payload `getOptionsSummary` uses, so
read the array's length there.

## 0.46.0

### Changed

- **`insiders` no longer counts tax withholding as selling.** Form 4 code `F` rows (shares
  withheld by the issuer to cover taxes at vest) arrive typed `SELL` but are mechanical, not a
  decision to sell. The `sold:` headline now sums open-market sales only; withholding shows as
  its own `withheld:` figure when present, and those rows read `TAX-W` in the table instead of
  a red `SELL`. `--json` is unchanged: it remains the exact API response, every row as filed.

## 0.45.0

### Fixed

- **`news --days N` now sends the parameter the API actually reads**, so the flag narrows the
  market-wide window as documented instead of being silently ignored. A short window can be
  legitimately empty; the command says so rather than widening it behind your back.
- **Dividend yield no longer renders 100x too small for fractional values.** A 2.89% yield
  displayed as 0.03%. Ratio-scaled fields and percent-scaled fields are now formatted by what
  the API serves, not by one shared assumption.
- Rejected-request hints (HTTP 400) now point at the caller's input rather than blaming the
  service, and exit 1, keeping the documented split: 1 means the API rejected the request,
  2 means the CLI refused the input before any request was sent.

## 0.44.0

### Added

- **Voluntary caller identity.** Set `SENTISENSE_SKILL` (the slug of the skill driving the
  tool) and `SENTISENSE_AGENT_NAME` (what your agent is called) and requests carry that
  identity in the User-Agent comment, as in `(stock-analysis; agent/research-desk)`. Both are
  optional, resolved flag first (`--skill`, `--agent`), then environment, then stored config
  (`auth --skill ... --agent ...`). Values are sanitized to a safe character set and capped at
  32 characters, so nothing you set can reshape the header.

## 0.43.0

### Changed

- **Surplus tickers are rejected, not dropped.** Single-ticker commands given two symbols exit
  2 with a message naming both, instead of silently answering for the first one.
- **Unknown tickers exit 4.** A command returning an empty result now verifies the symbol
  exists before exiting, so a typo reads as "no such symbol" rather than "no data".
- Help examples corrected to commands that answer with live data.

## 0.42.0

### Added

- **A command line interface, in this same package.** `npx -y sentisense quote NVDA` and
  thirteen siblings: `auth`, `health`, `quote`, `sentiment`, `mood`, `analysts`, `earnings`,
  `insiders`, `insights`, `congress`, `news`, `flows`, `options`, `screen`. Three output
  modes: a readable terminal layout, plain text when piped, and `--json` for the exact API
  response, envelope included. Stable exit codes 0 through 6, documented in the README. Keys
  come from `SENTISENSE_API_KEY` or a stored config at `~/.config/sentisense/` (mode 600,
  `auth --remove` to delete).
- **`stocks.getOptionsSummary(ticker)`**: the end-of-day options dossier as an SDK method.
- **`userAgentSuffix` client option**: append your tool's own identity to the User-Agent.

### Fixed

- `CongressTrade.party` and `state` are typed nullable, matching rows the wire actually serves.

## 0.41.0

### Added

- **`politicians.getMember(slug, options?)`** now takes `limit` and `offset`: `data
  .recentTrades` is one page of a member's history, and the server returns 200 by default
  rather than everything. Most members have a few dozen disclosures and still arrive complete
  in one call; a handful have thousands, and the longest is over 12,000. Read `totalCount` on
  the envelope for the size of the whole history and page through it. `options` is optional,
  so calls that omit it send exactly the request they sent before.

  `data.profile` and `data.topTickers` describe the whole history whatever page you ask for,
  so `profile.totalTrades` does not shrink with a small `limit`.

- **`GetPoliticianMemberOptions`**: the paging options type, exported for callers that build
  request options separately.

## 0.40.0

### Added

- **`politicians.getDirectory(options?)`**: discover tracked members of Congress and the page
  slug identifying each, so you can find who to query without knowing slugs upfront. Summary
  only, no trade data; use `politicians.getMember(slug)` for filings. Requires an API key but
  does not consume monthly quota, and is not tier-gated. Filter with `q`, page with `limit`
  and `offset`. Returns the unwrapped payload, matching `institutional.listInstitutions`.

  Unlike `getMembers`, the directory includes members who have **left Congress**. That roster
  lists who currently holds office, so a former member was previously reachable only if you
  already knew their slug.

- **`former` and `servedUntil` on `PoliticianSummary`**: the API has been returning both, but
  the type omitted them, so TypeScript callers could not read whether a member had left
  Congress. `former` is true only on a member detail or directory response, since the members
  roster serves sitting members exclusively.

## 0.39.0

### Added

- **`priceAsOf` on `StockPrice` and `StockQuote`**: when the market data behind `currentPrice`
  is from, in Unix milliseconds. Read it for freshness rather than `timestamp`, which is when
  the response was served and therefore always reads as now. Absent means unknown age, not fresh.

### Fixed

- `timestamp` is no longer documented as the price's age; it is the serve time of the response.

## 0.38.0

### Added

- **`client.screener`, a new resource for filtering the tracked universe.** `fields()` returns
  the full filterable catalog for both universes, `screens()` returns the curated screens
  shipped in the product, and `run({ plan, tickers, limit })` / `runEtfs({ plan, tickers, limit })`
  execute a plan against the stock and ETF universes. A plan is `{ filters, sort }` with each
  filter `{ fieldName, op, value }`, ANDed together. `limit` rides next to the plan on the
  request body rather than inside it, defaults to 100 and caps at 500; `tickers` is optional and
  omitting it screens the whole tracked universe.
- **Results carry `matched`, the pre-limit count**, so truncation is visible, and every row
  carries the full field set rather than only the fields you filtered on.
- **A curated `screen.plan` round-trips straight into `run()`** with nothing to rebuild. Those
  plans identify the field with `field` rather than `fieldName`; both keys are accepted on the
  way in, and `ScreenerFilter` / `ScreenerSort` type both.
- **New types**: `ScreenerFieldCatalog`, `ScreenerFieldDescriptor`, `ScreenerFieldOption`,
  `ScreenerPlan`, `ScreenerFilter`, `ScreenerSort`, `FeaturedScreen`, `ScreenerScreensResponse`,
  `ScreenerExecuteOptions`, `ScreenerExecuteResponse`, `ScreenerRow`,
  `EtfScreenerExecuteResponse`, `EtfScreenerRow`.

### Notes

- Three field semantics are documented on the resource because guessing them wrong produces a
  screen that looks fine and means nothing: `ANALYST_RATING_MEAN` is inverted (1.0 is strong
  buy, so bullish is `LTE`), `MA_CROSS_STATE` is ordinal (`1` golden cross, `-1` death cross,
  `0` neither), and `SENTIMENT_DIRECTION` is the sign of the 7-day SentiSense Score with a
  neutral band of plus-or-minus 5, not a polarity reading.
- Filter the Score fields on the band edges 5 / 13 / 23. Polarity-scale values like `0.5`
  behave as "any positive score". Nulls never match in either direction.

## 0.37.0

### Added

- **Listing lifecycle on `StockPrice` and `StockProfile`: `listingStatus`, `delistedDate`
  and `delistingReason`.** The same three fields `StockQuote` already declared are now typed
  on the price and profile responses, so they read without a cast. They are absent for an
  ordinarily listed stock, which is almost every ticker. `"DELISTED"` means every price
  field is frozen at the last trade before `delistedDate`, so do not render `changePercent`
  as a market move; `"PENDING_DELISTING"` means a merger or take-private is scheduled while
  the stock still trades, so the figures are current.

## 0.36.0

### Added

- **`client.earnings`, a new resource for what a company actually reported.**
  `getSummaries(ticker, { limit })` returns the per-quarter analysis report, newest first: one
  `EarningsQuarter` per fiscal period carrying the editorial headline, the KPI cards with
  year-over-year deltas, the guidance language as management phrased it, and a summary of
  the earnings call. It answers on the preview envelope, so branch on `isPreview`: a PRO
  key receives every hydrated quarter in full, a FREE key receives the latest quarter
  shaped rather than truncated (section titles in `summaryTopics` and `transcriptTopics`,
  `guidanceDirection` in place of the guidance language, two KPI cards plus
  `kpiHighlightCount`). A ticker with no stored quarter answers with an empty `data`
  array rather than a 404, and a quarter can gain its call summary on a later read, so
  branch on `hasTranscript` and read `transcriptGeneratedAt` rather than assuming a fixed
  lag.

- **`client.earnings.getRecent({ days, limit })`.** The cross-ticker view of who reported
  recently, newest first, as `RecentEarningsEntry` rows. Every key receives the full
  window it asks for. The window is bounded by `reportDate`, so a quarter reported inside
  it appears even when its call summary lands later. This is the backward-looking feed;
  `calendar.getEarnings()` remains the forward-looking one.

- New exported types: `EarningsQuarter`, `EarningsKpiHighlight`, `EarningsSource`,
  `RecentEarningsEntry`, `GetEarningsSummariesOptions` and `GetRecentEarningsOptions`.

## 0.35.0

### Added

- **`client.indexes`**: `list()`, `get(indexId)` and `history(indexId, days)`, with
  types for the listing, the snapshot, its constituents and the history series. A basket
  index fills `constituents`, `basketSize`, `coverage` and `totalMentions`; a composite
  index returns `null` for all four by construction, so check before iterating.

## 0.34.1

### Deprecated

- **`GetAISummaryOptions.forceRefresh` is deprecated and is no longer sent.** Stock
  reports are curated and served as published, so the option never changed the report a
  caller received. It stays in the type, marked `@deprecated`, so existing code keeps
  compiling; `getAISummary` now discards it rather than forwarding it. Drop it from your
  call. `depth` is unaffected.

## 0.34.0

### Fixed

- **The package is importable again from an ESM TypeScript project.** The `exports` map
  hoisted a single `types` entry above the `import` / `require` conditions, so under
  `module` / `moduleResolution: "NodeNext"` an ESM consumer resolved the CommonJS
  declarations for the ESM entry point and `new SentiSense()` failed to compile with
  `TS2351: This expression is not constructable`. That is the first line of the Quick Start,
  so the package was unusable in that configuration. Types are now declared per condition,
  pointing at the declaration file that matches each entry point. Bundler-style resolution
  was unaffected and stays unaffected.
- **`exports` now includes a `./package.json` subpath.** Tooling that reads a dependency's
  manifest through its export map (bundler plugins, framework CLIs, some test runners) threw
  `ERR_PACKAGE_PATH_NOT_EXPORTED` instead of getting the file.
- **`RateLimitError.retryAfter` can no longer be `NaN` or unbounded.** 0.33.0 clamped
  `Retry-After` inside the client's own retry loop but handed the raw header value to the
  error object, so a caller running its own backoff off `error.retryAfter` got `NaN` from an
  HTTP-date (`setTimeout` fires immediately on `NaN`, turning polite backoff into a hot loop)
  or a multi-hour wait from an oversized value. It is now clamped to `[0.5, 120]` seconds,
  and is `undefined` rather than `NaN` when the header is absent or unparseable.
- **Chart adjustment boundary corrected in the docs.** `GetChartOptions.timeframe` claimed
  that `"5Y"` and longer are split- and dividend-adjusted. Only `"10Y"` and `"MAX"` are: a
  `"5Y"` weekly close matches the `"1Y"` daily close for that week's last trading day, while
  the `"10Y"` bar for the same week is lower by the dividends paid since. Anyone diffing two
  ranges was reading that gap as a data bug.
- **`PreviewResponse.totalCount` documented accurately.** It said the field is absent on full
  PRO responses. It is present whenever the server knows the full size, including on a PRO
  response from a paged endpoint such as `politicians.getActivity`.
- **`SentimentSourceTone.mentionShare` and `StockSentiment.socialDominance` units.**
  `mentionShare` is a whole-number percent, rounded per source, so the array sums to about
  100 rather than exactly 100 (101 is common and is not a data error);
  `socialDominance` is a fraction (0.021 is 2.1%). They look interchangeable and are not.
- **`examples/news-search.ts` compiles.** It read a `topDocuments` field and passed an
  `expanded` option, neither of which the API has. `npm run typecheck` now covers `tests/`
  and `examples/` as well as `src/`, so a wrong signature in either is a build failure
  rather than something only a reader notices.

### Added

- **Paging and sorting on `institutional.getHolders`.** A widely held ticker is roughly
  6,000 rows and 1.5 MB per quarter. The new optional options object takes `limit`, `offset`,
  `sortBy` (`"shares"`, `"valueUsd"`, `"sharesChangePct"`) and `sortDir`. Omitting it sends
  the original unbounded request, so existing calls are unchanged. Note that `limit` is what
  activates the rest: sent without it, `offset` and the sort options are ignored server-side.
- **`TickerHolders.returnedCount`, `.offset` and `.notableChanges`.** A response to a request
  carrying `limit` returns all three, so a paging caller can size the walk and see the
  quarter's biggest position moves without scanning every page. All three are optional
  because the unbounded response omits them. `HolderNotableChanges` is exported.
- **`Holder.entitySlug` and `Holder.cikCount`.** `entitySlug` goes straight to
  `institutional.getInstitutionDetail()`; `cikCount` is populated when a row rolls up several
  SEC filers under one manager. Both are null for filers with no institution page.
- **Paging on `politicians.getActivity`.** A 90-day window is routinely well over a thousand
  disclosures and the server returns 200 by default with nothing in the payload to say it
  stopped. The new optional `limit` and `offset` (type `GetPoliticianActivityOptions`, which
  extends `GetPoliticiansOptions`) walk the rest; read `totalCount` on the envelope for the
  real size. Calling with no arguments sends exactly the request it always did.
- **`StockQuote.reportedCurrency`.** Names the currency the issuer reports in, matching
  `Fundamentals.reportedCurrency`. Absent means unknown, not USD.
- **`Document.sourceName`.** Publisher name for a news article, null on social sources where
  `source` already names the platform. It was on the wire but not on the type.

## 0.33.0

### Added

- **`stocks.getSentiment(ticker)`.** One call for a stock's headline sentiment picture: the
  SentiSense Score with its 30-day regime (`sentisenseScore`, `sentisenseScoreAvg30d`,
  `scoreLabel`, `direction`, `trend`, `scoreSparkline`), mention volume and social dominance,
  per-source tone in `bySource`, plus related tickers, story drivers, a narrative and an FAQ.
  Available in full on every API-key tier. Use
  `entityMetrics.getMetrics(ticker, "sentiment", ...)` instead when you need a time series over
  a specific window.
- **Long chart timeframes: `5Y`, `10Y` and `MAX`.** `stocks.getChart` now accepts the deep-history
  ranges in addition to the existing intraday and multi-month options. `ALL` remains accepted as an
  alias of `5Y`.
- **Automatic retry on deep-history warm-up.** Deep chart ranges can answer `202 Accepted` while the
  series is still being assembled. The client now waits for the interval the server asks for and
  retries, instead of surfacing the `202` as a result. If the data is still unavailable when the
  retries are exhausted it throws `DeepHistoryUnavailableError`, so a warm-up is never mistaken for
  an empty chart.
- **Cash-flow fields on `Fundamentals`.** `operatingCashFlow`, `capitalExpenditure` and
  `freeCashFlow` are now typed on the fundamentals response.
- **`Fundamentals.reportedCurrency`.** Fundamentals responses now name the currency the filer
  reports in ("USD", "KRW", "EUR", ...). Statement figures are as reported in that currency and
  are never converted to US dollars; foreign companies listed as ADRs file in their home
  currency while their listed share price is in USD. When the field is absent the currency is
  unknown, not implicitly USD. For non-USD filers the API serves `peRatio` / `psRatio` /
  `pbRatio` as `null` on purpose: a USD price over a home-currency per-share figure is a unit
  mismatch, so do not recompute them client-side.

### Fixed

- **`Retry-After` is now validated and clamped.** A large value previously left the client
  waiting for its full duration, and a non-numeric value (the header may legally carry an
  HTTP-date) parsed to `NaN`, which compared false against every threshold and retried
  immediately in a busy loop. Waits are now bounded at 30 seconds for deep-history retries and
  120 seconds for rate limiting, and any non-finite value falls back to the default wait.
- **`VERSION` now matches `package.json`.** The two had drifted, so the client advertised a
  stale version in its `User-Agent`.

## 0.31.0

### Breaking (removed)

- **`kb.getAllEntities`.** The unpaginated full-entity dump endpoint has been retired
  server-side (HTTP 410). Use `kb.getPopularEntities()` for suggestions, or
  `stocks.getEntities(ticker)` for the entities related to a ticker.

## 0.30.0

Removed methods whose endpoints no longer work. Both were unusable at runtime, so this
breaks only code that was already failing.

### Breaking (removed)

- **`entityMetrics.getMentions` / `getMentionCount` / `getMentionCountBySource` /
  `getSentiment` / `getSentimentBySource` / `getAverageSentiment`.** These called the v1
  `/entity-metrics/` endpoints, which the API retired in March 2026 (HTTP 410). Use
  `entityMetrics.getMetrics(symbol, { metricType })` and
  `entityMetrics.getDistribution(symbol, metricType)` instead.
- **`kb.getEntity`.** Its endpoint returned 400/404 for every id form, so it never worked;
  removed. Use `kb.getPopularEntities()`. (This entry originally also pointed at
  `kb.getAllEntities`, which was itself removed in 0.31.0.)
- Removed the now-orphaned exported types tied to those methods (`MentionData`,
  `MentionCount`, `SentimentData`, `EntityMetricsDateRange`, `GetMentionsOptions`,
  `GetMentionCountOptions`, `GetSentimentBySourceOptions`).

## 0.29.0

Corrects the declared return types of the methods whose responses are wrapped, so the
documented access pattern type-checks natively and the compiler rejects the old flat
access. Runtime behavior is unchanged: these endpoints have always returned the wrapper,
so any code that read the flat shape was already getting `undefined` or throwing.

### Breaking (types only)

Fourteen methods' return types now describe the wrapper the server actually sends. If your
code used the old (flat) shape, it was already broken at runtime; update the access site:

| Method(s) | Was `Promise<…>` | Now `Promise<…>` | Old access → new access |
|---|---|---|---|
| `institutional.getFlows` | `InstitutionalFlowsResponse` (flat) | `PreviewResponse<InstitutionalFlows>` | `r.inflows` → `r.data.inflows` |
| `institutional.getHolders` | `Holder[]` | `PreviewResponse<TickerHolders>` | `r.filter(...)` → `r.data.holders.filter(...)` |
| `institutional.getActivists` | `Holder[]` | `PreviewResponse<Holder[]>` | `r.length` → `r.data.length` |
| `insights.stock` / `stockRange` / `market` / `latest` / `user` | `Insight[] \| InsightPreviewResponse` | `PreviewResponse<Insight[]>` | `for (i of r)` → `for (i of r.data)` |
| `documents.getByTicker` / `getByTickerRange` / `getByEntity` / `search` / `getBySource` | `Document[]` | `DocumentSearchResponse` | `for (d of r)` → `for (d of r.documents)` |
| `stocks.getFundamentalsPeriods` | `FundamentalsPeriod[]` | `FundamentalsPeriodsResponse` | `r.map(...)` → `r.periods.map(...)` |
| `stocks.getCurrentFundamentals` | `Fundamentals` | `TtmFundamentals` | precise TTM fields (`peTTM`, `epsTTM`, …) instead of an index signature |

Unchanged (already correct): `stocks.getPrice` / `getChart` / `getQuote`,
`documents.getStories` / `getStoryDetail` / `getStoriesByTicker`, `insights.types`,
`institutional.getQuarters` / `listInstitutions`.

### Added

- Exported types for the wrappers: `InstitutionalFlows`, `TickerHolders`,
  `DocumentSearchResponse`, `FundamentalsPeriodsResponse`, `TtmFundamentals`.
- `InstitutionalFlowsResponse` and `InsightPreviewResponse` are retained but marked
  `@deprecated`; the former still aliases the inner flows payload.

## 0.28.0

- `institutional.getFlows`: `reportDate` is now optional (omit it for the latest quarter);
  added `isPending` / `filerCount` / `baselineFilerCount` coverage fields.
- Documented the response-shape wrappers in the README; fixed the example files that read
  the inner payload directly.
- `MarketSummary.totalMentions` / `topActiveStocks` documented as no longer populated.
