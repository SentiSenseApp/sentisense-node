import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import SentiSense, { type PulseTrending, type WhatChanged } from "../../src/index.js";

const cases = JSON.parse(readFileSync(new URL("../fixtures/consumer_pulse.json", import.meta.url), "utf8"));
const client = new SentiSense({ apiKey: "ssk_test" });
const mockFetch = vi.fn();

function serve(body: unknown, status = 200) {
  vi.stubGlobal("fetch", mockFetch);
  mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(body), {
    status, headers: { "Content-Type": "application/json" },
  }));
}

function request(path: string, params: Record<string, string> = {}) {
  expect(mockFetch).toHaveBeenCalledTimes(1);
  const [url, init] = mockFetch.mock.calls[0];
  expect(init.method).toBe("GET");
  const sent = new URL(url);
  expect(sent.pathname).toBe("/api/v1/" + path);
  expect(Object.fromEntries(sent.searchParams)).toEqual(params);
}

afterEach(() => {
  vi.unstubAllGlobals();
  mockFetch.mockReset();
});

describe("Consumer Pulse", () => {
  it("returns typed attention and open preview metadata", async () => {
    serve(cases.trending);
    const result: PulseTrending = await client.pulse.trending({ kind: "company", window: "30d", limit: 12 });
    request("pulse/trending", { kind: "company", window: "30d", limit: "12" });
    expect(result.rows[0].kind).toBe("company");
    expect(result.rows[0].attention.contributors[0].perDay?.current).toBe(9);
    expect(result.previewReason).toBe("NEW_PLAN");
    expect(result.withheldFields).toEqual(["rows"]);
    expect(result.upgrade?.plan).toBe("PRO");
    expect(result).toHaveProperty("futureField", "kept");
  });

  it("omits default options and supports product rows", async () => {
    serve({ ...cases.trending, kind: "product", rows: [{ ...cases.trending.rows[0], kind: "product", company: null }] });
    const result = await client.pulse.trending();
    request("pulse/trending");
    expect(result.rows[0].kind).toBe("product");
    expect(result.rows[0].company).toBeNull();
  });

  it("keeps zero distinct from absent for a sample company", async () => {
    serve(cases.stockProducts);
    const result = await client.pulse.stockProducts("EX", { days: 90 });
    request("pulse/stocks/EX", { days: "90" });
    expect(result.sampleCompany).toBe(true);
    expect(result.priceChange7d).toBeUndefined();
    expect(result.products[0].mentions7d).toBe(0);
    expect(result.products[0].wow).toBeUndefined();
  });

  it.each([false, true])("sends series=%s", async (series) => {
    serve(cases.companySocial);
    const result = await client.pulse.companySocial("Example", { window: "7d", series });
    request("pulse/companies/Example/social", { window: "7d", series: String(series) });
    expect(result.products[0].platforms[0].series?.[0]).toEqual(["2026-12-01", 101.5]);
    expect(result.officialPosts?.posts).toBe(0);
  });

  it("sends an ordered list as a single query parameter", async () => {
    serve(cases.entities);
    const result = await client.pulse.entities(["Example-App", "EX"], { days: 7 });
    request("pulse/entities", { ids: "Example-App,EX", days: "7" });
    expect(result.meta.maxIds).toBe(10);
    expect(result.rows[0]).toHaveProperty("newField", "kept");
  });

  it("lets the server enforce the cap without splitting the batch", async () => {
    const ids = Array.from({ length: 61 }, (_, i) => String(i));
    serve({ error: "too_many_ids", message: "Too many ids" }, 400);
    await expect(client.pulse.entities(ids)).rejects.toMatchObject({ code: "too_many_ids", status: 400 });
    request("pulse/entities", { ids: ids.join(",") });
  });

  it("allows discoveries without handles", async () => {
    serve(cases.discoveries);
    const result = await client.pulse.discoveries({ limit: 4 });
    request("pulse/discoveries", { limit: "4" });
    expect(result.rows[0].state).toBe("under_review");
    expect(result.rows[0].urlSlug).toBeUndefined();
  });

  it("resolves a slug to a profile and relationships", async () => {
    serve(cases.getEntity);
    const result = await client.ontology.getEntity("Example-App");
    request("ontology/entities/Example-App");
    expect(result.profile?.maker?.ticker).toBe("EX");
    expect(result.relatedEntities[0].relation?.direction).toBe("outbound");
    expect(result.latestMetrics.sentisense_score).toBe(0);
  });

  it("filters filing comparisons by form and limit", async () => {
    serve(cases.getWhatChanged);
    const result: WhatChanged = await client.stocks.getWhatChanged("EX", { form: "10-K", limit: 2 });
    request("stocks/EX/what-changed", { form: "10-K", limit: "2" });
    expect(result.sampleCompany).toBe(true);
    expect(result.data[0].diff?.blocks[0].newParagraphs).toBe(1);
  });

  it("keeps a withheld diff absent", async () => {
    serve(cases.preview);
    const result = await client.stocks.getWhatChanged("EX");
    request("stocks/EX/what-changed");
    expect(result.data[0].diff).toBeUndefined();
    expect(result.withheldFields).toEqual(["data[].diff"]);
  });
});
