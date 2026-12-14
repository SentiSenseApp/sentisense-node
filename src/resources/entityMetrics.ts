import type { APIClient } from "../client.js";
import { pathSegment } from "../pathSegment.js";
import type {
  MetricType,
  MetricsOptions,
  MetricDistributionOptions,
  ServingMetric,
  MetricDistribution,
  MetricSlice,
  MetricDimension,
  MetricMeanByOptions,
  MetricBaselines,
} from "../types.js";

export class EntityMetrics {
  constructor(private client: APIClient) {}

  /**
   * Get time-series metric data for an entity using the v2 Serving Metrics API.
   *
   * @param symbol   Ticker symbol (e.g. "AAPL") or entity urlSlug (e.g. "Nancy-Pelosi",
   *                 case-insensitive; discover slugs via stocks.getEntities()).
   * @param options  Metric type and optional time range / resolution. The App Store metrics
   *                 (`app_review_count`, `app_rating`, `app_all_ratings_count`,
   *                 `app_all_ratings_avg`) apply to product entities with a tracked app, so pass
   *                 an entity slug such as "Instagram", not a ticker.
   */
  async getMetrics(
    symbol: string,
    options: MetricsOptions = {},
  ): Promise<ServingMetric[]> {
    const { metricType = "sentiment", startTime, endTime, maxDataPoints } = options;
    return this.client.get(
      `/api/v2/metrics/entity/${pathSegment("entityMetrics.getMetrics", "symbol", symbol)}/metric/${pathSegment("entityMetrics.getMetrics", "options.metricType", metricType)}`,
      {
        ...(startTime !== undefined && { startTime }),
        ...(endTime !== undefined && { endTime }),
        ...(maxDataPoints !== undefined && { maxDataPoints }),
      },
    );
  }

  /**
   * Get a metric broken down by dimension (default dimension: source).
   *
   * `valueType` on the response says what each number in `distribution` is. For a count metric
   * such as `"mentions"` it is `"SHARE_PERCENT"`: each source's percentage share of the total,
   * summing to about 100. For `"sentiment"` it is `"MEAN"`: each source's mean polarity over the
   * window, in [-1, 1]. `"sentisense_score"` has no per-source split and answers with an empty
   * distribution.
   *
   * @param symbol     Ticker symbol (e.g. "AAPL") or entity urlSlug.
   * @param metricType The metric to break down (e.g. "mentions" or "sentiment").
   * @param options    Optional dimension, and an optional window as `startTime` / `endTime` in
   *                   epoch milliseconds. Without a window the API uses the last 7 days.
   */
  async getDistribution(
    symbol: string,
    metricType: MetricType,
    options: MetricDistributionOptions = {},
  ): Promise<MetricDistribution> {
    const { dimension = "source", startTime, endTime } = options;
    return this.client.get(
      `/api/v2/metrics/entity/${pathSegment("entityMetrics.getDistribution", "symbol", symbol)}/distribution/${pathSegment("entityMetrics.getDistribution", "metricType", metricType)}`,
      {
        dimension,
        ...(startTime !== undefined && { startTime }),
        ...(endTime !== undefined && { endTime }),
      },
    );
  }

  /**
   * List the slices the API reports for one entity's metric.
   *
   * Today it returns only the entity's own type marker, `[{ dimension: "type", values: ["root"] }]`,
   * for every entity and metric. It does not list `"source"` or `"publisher"`, which
   * `getDistribution()` accepts, so it cannot tell you what a metric breaks down by. To break a
   * metric down by source, pass `"source"` to `getDistribution()` directly.
   *
   * Returns a plain array. Available on every tier; each call counts against the monthly quota.
   *
   * @param symbol     Ticker symbol (e.g. "AAPL") or entity urlSlug (e.g. "Nancy-Pelosi").
   * @param metricType The metric to look up (e.g. "mentions").
   * @throws {SentiSenseError} Before any request, when `symbol` or `metricType` is empty,
   *         whitespace only, `"."` or `".."`.
   */
  async getSlices(symbol: string, metricType: MetricType): Promise<MetricSlice[]> {
    return this.client.get(
      `/api/v2/metrics/entity/${pathSegment("entityMetrics.getSlices", "symbol", symbol)}/metric/${pathSegment("entityMetrics.getSlices", "metricType", metricType)}/slices`,
    );
  }

  /**
   * Get the mean of a metric per source, publisher or type over a window.
   *
   * Resolves to a flat object of dimension value to mean, e.g. `{ News: 0.42, Reddit: -0.05 }`.
   * For `"sentiment"` by `"source"` each value is that source's average polarity in [-1, 1], the
   * mean of its daily readings with each day counting once: the same numbers
   * `getDistribution(symbol, "sentiment")` returns. Pass `weighting: "mentions"` to weight each day
   * by its mentions instead, so each mention counts once; values with fewer than 10 mentions in the
   * window are then left out. A window with no data resolves to `{}`.
   *
   * Available on every tier; each call counts against the monthly quota.
   *
   * @param symbol     Ticker symbol (e.g. "AAPL") or entity urlSlug (e.g. "Nancy-Pelosi").
   * @param metricType The metric to average (e.g. "sentiment").
   * @param dimension  What to group by: `"source"`, `"publisher"` or `"type"`.
   * @param options    Optional window as `startTime` / `endTime` in epoch milliseconds (the API
   *                   defaults to the last 7 days), and `weighting`.
   * @throws {SentiSenseError} Before any request, when `symbol`, `metricType` or `dimension` is
   *         empty, whitespace only, `"."` or `".."`.
   */
  async getMeanBy(
    symbol: string,
    metricType: MetricType,
    dimension: MetricDimension,
    options: MetricMeanByOptions = {},
  ): Promise<Record<string, number>> {
    const { startTime, endTime, weighting } = options;
    return this.client.get(
      `/api/v2/metrics/entity/${pathSegment("entityMetrics.getMeanBy", "symbol", symbol)}/metric/${pathSegment("entityMetrics.getMeanBy", "metricType", metricType)}/mean-by/${pathSegment("entityMetrics.getMeanBy", "dimension", dimension)}`,
      {
        ...(startTime !== undefined && { startTime }),
        ...(endTime !== undefined && { endTime }),
        ...(weighting !== undefined && { weighting }),
      },
    );
  }

  /**
   * Get the weekly baselines for one entity's metric: a historical baseline (the entity against
   * its own past) and a peer baseline (against comparable entities).
   *
   * `baselines` holds the types that have been computed, keyed `"HISTORICAL_WEEKLY"` and
   * `"PEER_WEEKLY"`; `availableBaselines` lists those keys. Read the units note on
   * `MetricBaselineWeek` before comparing a baseline with a daily reading: the baseline
   * values are means over stored rows, not the daily series' unit.
   *
   * Available on every tier; each call counts against the monthly quota.
   *
   * @param symbol     Ticker symbol (e.g. "AAPL") or entity urlSlug (e.g. "Tim-Cook").
   * @param metricType The metric (e.g. "sentiment" or "mentions").
   * @throws {SentiSenseError} Before any request, when `symbol` or `metricType` is empty,
   *         whitespace only, `"."` or `".."`.
   */
  async getBaselines(symbol: string, metricType: MetricType): Promise<MetricBaselines> {
    return this.client.get(
      `/api/v2/metrics/entity/${pathSegment("entityMetrics.getBaselines", "symbol", symbol)}/baselines/${pathSegment("entityMetrics.getBaselines", "metricType", metricType)}`,
    );
  }
}
