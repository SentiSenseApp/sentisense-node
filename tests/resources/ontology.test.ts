import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SentiSense from "../../src/index.js";
import type { EntitySearchResult, KBEntity, OntologyEntity } from "../../src/index.js";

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

describe("kb, the deprecated name of ontology", () => {
  it("is the same instance as client.ontology", () => {
    expect(client.kb).toBe(client.ontology);
  });

  it("returns the same rows from the ontology routes", async () => {
    const rows = [{ id: "e-1", displayName: "Apple Inc.", type: "COMPANY", urlSlug: "apple" }];
    mockFetch.mockResolvedValueOnce(jsonResponse(rows));
    const viaOntology = await client.ontology.getPopularEntities();
    mockFetch.mockResolvedValueOnce(jsonResponse(rows));
    const viaKb = await client.kb.getPopularEntities();
    expect(viaKb).toEqual(viaOntology);
    expect(mockFetch.mock.calls[1][0] as string).toContain("/api/v1/ontology/entities/popular");

    mockFetch.mockResolvedValueOnce(jsonResponse([]));
    await client.kb.searchEntities("Tesla");
    expect(mockFetch.mock.calls[2][0] as string).toContain("/api/v1/ontology/entities/search");
  });

  it("KBEntity is the OntologyEntity type", () => {
    const entity: OntologyEntity = { id: "e-1", displayName: "Apple Inc.", type: "COMPANY" } as OntologyEntity;
    const legacy: KBEntity = entity;
    const back: OntologyEntity = legacy;
    expect(back).toBe(entity);
  });

  it("marks client.kb and KBEntity @deprecated in the source", () => {
    const client_ = readFileSync(new URL("../../src/client.ts", import.meta.url), "utf8");
    expect(client_).toMatch(/@deprecated Use `client\.ontology`\.\s*\*\/\s*readonly kb: Ontology;/);
    const types = readFileSync(new URL("../../src/types.ts", import.meta.url), "utf8");
    expect(types).toMatch(/@deprecated Use `OntologyEntity`\.\s*\*\/\s*export type KBEntity = OntologyEntity;/);
  });
});
