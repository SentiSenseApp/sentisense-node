import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SentiSense from "../../src/index.js";
import { publicId, withPublicIds } from "../../src/entityIds.js";
import type { EntitySearchResult } from "../../src/index.js";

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

describe("ontology.searchEntities", () => {
  it("calls GET /api/v1/ontology/entities/search with the query", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    await client.ontology.searchEntities("Tesla");
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("/api/v1/ontology/entities/search");
    expect(url).toContain("q=Tesla");
  });

  it("forwards the type and limit filters", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    await client.ontology.searchEntities("Musk", { type: "person", limit: 5 });
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("type=person");
    expect(url).toContain("limit=5");
  });

  it("returns a bare array, not a preview envelope", async () => {
    const hit: EntitySearchResult = {
      name: "Tesla, Inc.",
      urlSlug: "tesla",
      type: "company",
      ticker: "TSLA",
    };
    mockFetch.mockResolvedValueOnce(jsonResponse([hit]));
    const results = await client.ontology.searchEntities("Tesla");
    expect(Array.isArray(results)).toBe(true);
    expect(results[0].ticker).toBe("TSLA");
    expect(results[0].urlSlug).toBe("tesla");
  });

  it("reads an entity with no ticker without inventing one", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([{ name: "Elon Musk", urlSlug: "elon-musk", type: "person", ticker: null }]),
    );
    const results = await client.ontology.searchEntities("Elon Musk");
    expect(results[0].ticker).toBeNull();
    expect(results[0].type).toBe("person");
  });
});

describe("ontology.getPopularEntities", () => {
  it("reads the fields the API sends without a cast", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([
        {
          id: "e-65",
          displayName: "Elon Musk",
          type: "PERSON",
          relatedStock: "TSLA",
          iconUrl: null,
          title: null,
          category: null,
          urlSlug: "Elon-Musk",
        },
      ]),
    );
    const [entity] = await client.ontology.getPopularEntities();
    expect(mockFetch.mock.calls[0][0] as string).toContain("/api/v1/ontology/entities/popular");
    expect(entity.displayName).toBe("Elon Musk");
    expect(entity.urlSlug).toBe("Elon-Musk");
    expect(entity.relatedStock).toBe("TSLA");
  });
});

describe("entity ids", () => {
  const row = { displayName: "x", type: "PERSON", urlSlug: "x", iconUrl: null };

  it("leaves the retiring keys out of lists", async () => {
    const kept = { displayName: "x", type: "PERSON", urlSlug: "x" };
    mockFetch.mockResolvedValueOnce(jsonResponse([{ ...row, id: "kb/person/1" }]));
    expect(await client.ontology.getPopularEntities()).toEqual([kept]);
    mockFetch.mockResolvedValueOnce(jsonResponse([{ ...row, id: "kb/person/1" }]));
    expect(await client.stocks.getEntities("AAPL")).toEqual([kept]);
  });

  it("keeps an id on the entity you asked for only", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({
      entity: { ...row, id: "kb/person/66" },
      relatedEntities: [{ ...row, id: "kb/company/35", relation: { type: "LEADS", direction: "outbound" } }],
    }));
    const detail = await client.ontology.getEntity("kb/person/66");
    expect(mockFetch.mock.calls[0][0]).toBe("https://app.sentisense.ai/api/v1/ontology/entities/kb-person-66");
    expect(detail.entity.id).toBe("kb-person-66");
    expect(Object.keys(detail.entity)).not.toContain("iconUrl");
    expect(detail.relatedEntities[0].relation?.type).toBe("LEADS");
    expect(Object.keys(detail.relatedEntities[0])).not.toContain("id");
  });

  it.each([true, false])("reads every id the same before and after the API switches (slash: %s)", async (slash) => {
    const kb = (kind: string, n: number) => (slash ? `kb/${kind}/${n}` : `kb-${kind}-${n}`);
    mockFetch.mockResolvedValueOnce(jsonResponse([{ ticker: "AAPL", kbEntityId: kb("company", 1) }]));
    expect((await client.stocks.listDetailed())[0].kbEntityId).toBe("kb-company-1");
    mockFetch.mockResolvedValueOnce(jsonResponse({ documents: [{ id: "1", sentiment: [{ entityId: kb("etf", 28) }] }] }));
    expect((await client.documents.getByTicker("VOO")).documents[0].sentiment[0].entityId).toBe("kb-etf-28");
    mockFetch.mockResolvedValueOnce(jsonResponse({
      kbEntityId: kb("company", 1),
      entities: [{ entityId: kb("person", 1), hierarchicalKey: `${kb("company", 1)}#x`, value: 2 }],
    }));
    expect(await client.stocks.getMetricsBreakdown("AAPL", "sentiment", { startTime: 1, endTime: 2 })).toEqual({
      kbEntityId: "kb-company-1",
      entities: [{ entityId: "kb-person-1", value: 2 }],
    });
  });

  it("changes nothing that is not an entity id", () => {
    expect(publicId("Tim-Cook")).toBe("Tim-Cook");
    expect(publicId("kb/a/b/c")).toBe("kb/a/b/c");
    expect(publicId(null)).toBeNull();
    expect(withPublicIds({ note: "kb/person/1", kbEntityId: null })).toEqual({ note: "kb/person/1", kbEntityId: null });
  });
});
