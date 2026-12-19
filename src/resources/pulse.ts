import type { APIClient } from "../client.js";
import { pathSegment } from "../pathSegment.js";
import type {
  PulseCompanySocial, PulseCompanySocialOptions,
  PulseDiscoveries, PulseDiscoveriesOptions,
  PulseEntities, PulseEntitiesOptions,
  PulseStockProducts, PulseStockProductsOptions,
  PulseTrending, PulseTrendingOptions,
} from "../types.js";

export class Pulse {
  constructor(private client: APIClient) {}

  /**
   * Consumer Pulse: trending products or companies by changes in attention.
   * Both surges and declines qualify. Choose a 7d or 30d window and 1 to 60 rows.
   * For mention volume and weekly growth use `client.trackers.get("trending-products")`.
   * Pulse measures attention to products as a signal for public companies,
   * not a list of things to buy.
   */
  async trending(options?: PulseTrendingOptions): Promise<PulseTrending> {
    return this.client.get("/api/v1/pulse/trending", options);
  }

  /**
   * Consumer Pulse: product attention for a ticker over the requested days.
   * Read `windowDays` for the history served. Pulse measures attention to
   * products as a signal for public companies, not a list of things to buy.
   */
  async stockProducts(ticker: string, options?: PulseStockProductsOptions): Promise<PulseStockProducts> {
    return this.client.get(
      `/api/v1/pulse/stocks/${pathSegment("pulse.stockProducts", "ticker", ticker)}`,
      options,
    );
  }

  /**
   * Consumer Pulse: brand mentions and product attention by ticker or company slug.
   * Choose 7d or 30d. Request series for daily platform readings when available.
   * Pulse measures attention to products as a signal for public companies,
   * not a list of things to buy.
   */
  async companySocial(handle: string, options?: PulseCompanySocialOptions): Promise<PulseCompanySocial> {
    return this.client.get(
      `/api/v1/pulse/companies/${pathSegment("pulse.companySocial", "handle", handle)}/social`,
      options,
    );
  }

  /**
   * Consumer Pulse: product attention rows, not entity records, for slugs or tickers.
   * Sends one request for all ids. The API accepts 10 distinct entities on FREE
   * and 60 on PRO. Pulse measures attention to products as a signal for public
   * companies, not a list of things to buy.
   */
  async entities(ids: readonly string[], options?: PulseEntitiesOptions): Promise<PulseEntities> {
    return this.client.get("/api/v1/pulse/entities", { ...options, ids: ids.join(",") });
  }

  /**
   * Consumer Pulse: new discoveries from product attention and brand mentions.
   * Returns up to 20 discoveries, newest first. Pulse measures attention to
   * products as a signal for public companies, not a list of things to buy.
   */
  async discoveries(options?: PulseDiscoveriesOptions): Promise<PulseDiscoveries> {
    return this.client.get("/api/v1/pulse/discoveries", options);
  }
}
