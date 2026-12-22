import type { APIClient } from "../client.js";
import { pathSegment } from "../pathSegment.js";
import { REMOVED_FIELDS, withoutRemoved } from "../removed.js";
import type {
  DocumentSearchResponse,
  DocumentSource,
  GetByEntityOptions,
  GetBySourceOptions,
  GetByTickerOptions,
  GetByTickerRangeOptions,
  GetStoriesByTickerOptions,
  GetStoriesOptions,
  SearchDocumentsOptions,
  SearchStoriesOptions,
  Story,
  StoryDetail,
} from "../types.js";

export class Documents {
  constructor(private client: APIClient) {}

  /** Get document metrics for a stock. The rows are in `documents`. */
  async getByTicker(ticker: string, options?: GetByTickerOptions): Promise<DocumentSearchResponse> {
    return withoutRemoved(
      await this.client.get<DocumentSearchResponse>(`/api/v1/documents/ticker/${pathSegment("documents.getByTicker", "ticker", ticker)}`, options),
      REMOVED_FIELDS.documents,
    );
  }

  /** Get document metrics for a stock within a date range. The rows are in `documents`. */
  async getByTickerRange(ticker: string, options: GetByTickerRangeOptions): Promise<DocumentSearchResponse> {
    return withoutRemoved(
      await this.client.get<DocumentSearchResponse>(
        `/api/v1/documents/ticker/${pathSegment("documents.getByTickerRange", "ticker", ticker)}/range`,
        options,
      ),
      REMOVED_FIELDS.documents,
    );
  }

  /** Get document metrics for an ontology entity. The rows are in `documents`. */
  async getByEntity(entityId: string, options?: GetByEntityOptions): Promise<DocumentSearchResponse> {
    return withoutRemoved(
      await this.client.get<DocumentSearchResponse>(
        `/api/v1/documents/entity/${pathSegment("documents.getByEntity", "entityId", entityId)}`,
        options,
      ),
      REMOVED_FIELDS.documents,
    );
  }

  /** Smart search with natural language query parsing. The rows are in `documents`. */
  async search(query: string, options?: SearchDocumentsOptions): Promise<DocumentSearchResponse> {
    return withoutRemoved(
      await this.client.get<DocumentSearchResponse>("/api/v1/documents/search", { query, ...options }),
      REMOVED_FIELDS.documents,
    );
  }

  /** Get latest document metrics from a source type. The rows are in `documents`. */
  async getBySource(source: DocumentSource, options?: GetBySourceOptions): Promise<DocumentSearchResponse> {
    return withoutRemoved(
      await this.client.get<DocumentSearchResponse>(
        `/api/v1/documents/source/${pathSegment("documents.getBySource", "source", source)}`,
        options,
      ),
      REMOVED_FIELDS.documents,
    );
  }

  /** Get AI-curated news story clusters. */
  async getStories(options?: GetStoriesOptions): Promise<Story[]> {
    return this.client.get("/api/v1/documents/stories", options);
  }

  /**
   * Get full story detail by cluster ID: a flat {@link StoryDetail}, not a preview envelope.
   *
   * The response carries `storySource` and `isLive` alongside the story body, plus a
   * `timeline` array of dated updates, newest first and empty when the story has none.
   */
  async getStoryDetail(storyId: string): Promise<StoryDetail> {
    return this.client.get(`/api/v1/documents/stories/${pathSegment("documents.getStoryDetail", "storyId", storyId)}`);
  }

  /**
   * Free-text search across the AI-curated stories, newest first.
   *
   * The query is parsed like {@link Documents.search}: explicit entity ids first, then entities
   * recognised in the text, then the remaining words as keywords that must all appear in the
   * story's own title or summary. The rows are the same {@link Story} shape {@link
   * Documents.getStories} returns, so an `id` can go straight to {@link Documents.getStoryDetail}.
   */
  async searchStories(options: SearchStoriesOptions): Promise<Story[]> {
    return this.client.get("/api/v1/documents/stories/search", options);
  }

  /** Get stories for a specific stock. */
  async getStoriesByTicker(
    ticker: string,
    options?: GetStoriesByTickerOptions,
  ): Promise<Story[]> {
    return this.client.get(
      `/api/v1/documents/stories/ticker/${pathSegment("documents.getStoriesByTicker", "ticker", ticker)}`,
      options,
    );
  }

}
