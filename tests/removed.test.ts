import { readFileSync, readdirSync } from "node:fs";
import { produce } from "immer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SentiSense, { SentiSenseError } from "../src/index.js";
import type { Fundamentals, MarketMood, OntologyEntity, StockEntity } from "../src/index.js";

const mockFetch = vi.fn();
beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);
});
const client = new SentiSense({ apiKey: "ssk_test" });
const answer = (body: unknown) =>
  mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } }));

function thrown(read: () => unknown): SentiSenseError {
  try {
    read();
  } catch (error) {
    expect(error).toBeInstanceOf(SentiSenseError);
    return error as SentiSenseError;
  }
  throw new Error("expected a throw");
}

type Row = Record<string, unknown>;
const entity = { id: "kb/person/1", iconUrl: null, displayName: "Tim Cook", type: "PERSON", urlSlug: "Tim-Cook" };
const statement = { ticker: "A", revenue: 1, sharesOutstanding: null, source: "", dataSource: "" };
const day = { snapshotDate: "2026-12-01", source: "" };
const envelope = (data: unknown) => ({ isPreview: false, previewReason: null, data });

const CASES: [string, unknown, () => Promise<unknown>, string[]][] = [
  ["stock entity", [entity], async () => (await client.stocks.getEntities("A"))[0], ["id", "iconUrl"]],
  ["popular entity", [entity], async () => (await client.ontology.getPopularEntities())[0], ["id", "iconUrl"]],
  ["related entity", { entity, relatedEntities: [entity] }, async () => (await client.ontology.getEntity("x")).relatedEntities[0], ["id", "iconUrl"]],
  ["entity", { entity, relatedEntities: [] }, async () => (await client.ontology.getEntity("x")).entity, ["iconUrl"]],
  ["statement", statement, () => client.stocks.getFundamentals("A"), ["sharesOutstanding", "source", "dataSource"]],
  ["period", { periods: [statement] }, async () => (await client.stocks.getFundamentalsHistory("A")).periods[0], ["sharesOutstanding", "source"]],
  ["search", { documents: [], searchTicker: "kb/etf/1" }, () => client.documents.search("x"), ["searchTicker"]],
  ["ticker documents", { documents: [], searchTicker: "A" }, () => client.documents.getByTicker("A"), ["searchTicker"]],
  ["rating", { ticker: "A", rated: false, betaNotice: "" }, () => client.stocks.getRating("A"), ["betaNotice"]],
  ["consensus day", envelope({ history: [day] }), async () => (await client.analyst.consensusHistory("A")).data.history[0], ["source"]],
  ["breakdown row", { entities: [{ entityId: "x", hierarchicalKey: "x" }] }, async () => ((await client.stocks.getMetricsBreakdown("A", "sentiment", { startTime: 1, endTime: 2 })).entities as Row[])[0], ["hierarchicalKey"]],
];

describe("names removed in 1.0.0", () => {
  it.each(CASES)("%s drops them and stays an ordinary object", async (_kind, body, read, names) => {
    answer(body);
    const row = (await read()) as Row;
    for (const name of names) expect(row[name]).toBeUndefined();
    // Every own property, hidden ones included, is a plain value.
    for (const property of Object.values(Object.getOwnPropertyDescriptors(row))) {
      expect(property).toMatchObject({ enumerable: true, writable: true });
      expect(property.get).toBeUndefined();
    }
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
    // immer 10 copies every own property, as Redux Toolkit does when a store takes the row.
    const stored = produce({ row: null as Row | null }, (draft) => {
      draft.row = row;
    });
    const edited = produce(stored, (draft) => {
      draft.row!.note = "mine";
    });
    expect(edited.row).toEqual({ ...row, note: "mine" });
  });

  it("client.kb names client.ontology", () => {
    // @ts-expect-error client.kb is gone
    expect(thrown(() => client.kb.getPopularEntities()).message).toContain("Use client.ontology.");
    expect(Object.keys(client)).not.toContain("kb");
  });

  it("does not send the removed forceRefresh", async () => {
    answer({});
    // @ts-expect-error forceRefresh is gone
    await client.stocks.getAISummary("A", { depth: "deep", forceRefresh: true });
    expect(mockFetch.mock.calls[0][0]).toMatch(/ai-summary\?depth=deep$/);
  });

  it("does not compile", () => {
    // Types are erased at run time, so `npm run typecheck` is what checks this block.
    const reads = (e: StockEntity, o: OntologyEntity, f: Fundamentals, m: MarketMood) => [
      // @ts-expect-error use urlSlug
      e.id,
      // @ts-expect-error use displayName
      e.name,
      // @ts-expect-error always empty
      o.iconUrl,
      // @ts-expect-error use urlSlug
      o.id,
      // @ts-expect-error use weightedAverageSharesDiluted
      f.sharesOutstanding,
      // @ts-expect-error use lineSources
      f.source,
      // @ts-expect-error use fiscalPeriod
      f.timeframe,
      // The documented way to a field this package does not declare yet.
      (f as Record<string, unknown>).newField,
      (e as Record<string, unknown>).newField,
      (o as Record<string, unknown>).newField,
      (m as Record<string, unknown>).newField,
      // @ts-expect-error not a field of the Market Mood
      m.newField,
    ];
    expect(reads).toBeTypeOf("function");
    // @ts-expect-error forced is gone
    const forced = () => client.stocks.getProfile("A", { forced: true });
    expect(forced).toBeTypeOf("function");
  });
});

it("every public type can be imported by name", () => {
  const src = new URL("../src/", import.meta.url);
  const index = readFileSync(new URL("index.ts", src), "utf8");
  const files = ["types.ts", ...readdirSync(new URL("resources/", src)).map((f) => `resources/${f}`)];
  const missing = files.flatMap((file) =>
    [...readFileSync(new URL(file, src), "utf8").matchAll(/^export (?:interface|type) (\w+)/gm)]
      .map((m) => m[1])
      .filter((name) => !new RegExp(`\\b${name}\\b`).test(index)),
  );
  expect(missing).toEqual([]);
});
