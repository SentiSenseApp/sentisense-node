import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import SentiSense from "../../src/index.js";
import type {
  EntityDetail, PulseCompanySocial, PulseDiscoveries, PulseEntities, PulseStockProducts, PulseTrending,
  WhatChanged,
} from "../../src/index.js";
import cases from "../fixtures/consumer_pulse.json";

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
    const spike = result.rows[1];
    expect(spike.company?.listing).toBe("XETRA: EXC");
    expect(spike.attention.change).toBe(60.5);
    expect(spike.attention.driverLevels.search).toBe(2);
    expect(spike.attention.anomaly?.kind).toBe("spike");
    expect(spike.attention.anomaly?.since).toBe("2026-11-30");
    expect(spike.attention.anomaly?.zscore).toBe(3.58);
    expect(spike.attention.anomaly?.drivers).toEqual(["mentions"]);
    expect(spike.attention.confidence.historyDays).toBe(42);
    expect(spike.attention.coverage.observedThrough).toBe("2026-12-01");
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
    expect(result.priceChange7d).toBe(-0.024);
    expect(result.products[1].mentions7d).toBe(0);
    expect(result.products[1].wow).toBeUndefined();
    const row = result.products[0];
    expect([row.mentions7d, row.mentionsPrior7d, row.wow]).toEqual([141, 62, 1.2742]);
    expect([row.appReviewCount7d, row.appRating]).toEqual([1450, 4.3]);
    expect([row.sentiment, row.sentimentDelta7d, row.unpricedAttention]).toEqual([0.1, 0.05, false]);
    expect(result.unpricedAttention[1].urlSlug).toBe("Example-Maps");
    expect(result.unpricedAttention[1].flaggedOn).toBe("2026-11-30");
  });

  it("returns preview fields beside the rows or products", async () => {
    serve(cases.stockProductsPreview);
    const products = await client.pulse.stockProducts("EX");
    expect(products.withheldFields).toEqual(["products[].mentionsDaily"]);
    expect(products.upgrade?.sampleTickers).toEqual(["TSLA", "NFLX"]);
    serve(cases.companySocialPreview);
    const social = await client.pulse.companySocial("EX");
    expect([social.isPreview, social.previewReason]).toEqual([true, "PRO_REQUIRED"]);
    expect(social.withheldFields).toEqual(["window"]);
    expect(social.upgrade?.plan).toBe("PRO");
  });

  it.each([false, true])("sends series=%s", async (series) => {
    serve(cases.companySocial);
    const result = await client.pulse.companySocial("Example", { window: "7d", series });
    request("pulse/companies/Example/social", { window: "7d", series: String(series) });
    expect(result.products[0].platforms[0].series?.[0]).toEqual(["2026-12-01", 101.5]);
    expect(result.products[0].platforms[1].change).toBe(0.3);
    expect(result.officialPosts?.posts).toBe(0);
    expect(result.officialPosts?.change).toBeNull();
    const posts = result.products[0].officialPosts;
    expect([posts?.weekStart, posts?.weekEnd]).toEqual([1795478400, 1796083200]);
    expect([posts?.interactions, posts?.change]).toEqual([4150000, 8.4]);
    expect(posts?.topPost?.publishedAt).toBe(1795800000);
    expect(posts?.topPost?.interactions).toBe(910000);
    expect([result.accounts[0].handle, result.accounts[0].asOf]).toEqual(["example", "2026-11-30"]);
    const [followers, media] = result.accounts[0].metrics;
    expect([followers.metric, followers.value, followers.change]).toEqual(["followers", 37200000, 0.4]);
    expect(media.change).toBeNull();
    expect(result.products[1].attention.change).toBeNull();
  });

  it("sends an ordered list as a single query parameter", async () => {
    serve(cases.entities);
    const result = await client.pulse.entities(["Example-App", "EX"], { days: 7 });
    request("pulse/entities", { ids: "Example-App,EX", days: "7" });
    expect(result.meta.maxIds).toBe(10);
    expect(result.windowDays).toBe(30);
    expect(result.rows[0]).toHaveProperty("newField", "kept");
    expect(result.rows[2].parentListing).toBe("KRX: 000000");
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
    expect(result.rows[1].groundingTier).toBe("Direct");
    expect([result.rows[1].mentionCount, result.rows[1].distinctDocCount]).toEqual([17, 16]);
    expect(result.rows[1].parentName).toBe("Example");
  });

  it("resolves a slug to a profile and relationships", async () => {
    serve(cases.getEntity);
    const result = await client.ontology.getEntity("Example-App");
    request("ontology/entities/Example-App");
    expect(result.profile?.maker?.ticker).toBe("EX");
    expect(result.relatedEntities[0].relation?.direction).toBe("outbound");
    expect(result.latestMetrics.sentisense_score).toBe(0);
    expect(result.entity.appId).toBe("1234567890");
    expect(result.profile?.family?.urlSlug).toBe("Example-Apps");
    expect(result.profile?.modelLines?.[0].introduced).toBe("2025-06");
    expect(result.profile?.appStoreUrl).toBe("https://apps.apple.com/app/id1234567890");
    expect(result.relatedEntities[1].relation?.properties?.retired).toBe("2026-09");
  });

  it("reads a person's roles and founding, and a row reached through the company", async () => {
    serve(cases.getEntityPerson);
    const person = await client.ontology.getEntity("Alex-Example");
    const [current, former] = person.profile?.roles ?? [];
    expect([current.role, current.since, current.until]).toEqual(["CEO", "2015", undefined]);
    expect([former.until, former.company.listing]).toEqual(["2009", "KRX: 000000"]);
    expect(person.profile?.founderOf?.[0].year).toBe("1999");
    expect(person.profile?.founderOf?.[0].company.ticker).toBe("EX");
    expect(person.profile?.nationality).toBe("Uruguayan");
    expect(person.relatedEntities[3].relation?.via?.urlSlug).toBe("Example");
    serve(cases.getEntityCompany);
    const company = await client.ontology.getEntity("Example-Phones");
    expect([company.profile?.founded, company.profile?.headquarters]).toEqual(["1969", "Montevideo, Uruguay"]);
  });

  it("filters filing comparisons by form and limit", async () => {
    serve(cases.getWhatChanged);
    const result: WhatChanged = await client.stocks.getWhatChanged("EX", { form: "10-K", limit: 2 });
    request("stocks/EX/what-changed", { form: "10-K", limit: "2" });
    expect(result.sampleCompany).toBe(true);
    const filing = result.data[0];
    expect([filing.filedAt, filing.reportDate]).toEqual(["2026-12-01", "2026-09-30"]);
    expect(filing.edgarUrl).toContain("https://www.sec.gov/");
    expect([filing.diff?.changedRatio, filing.diff?.noveltyRatio]).toEqual([0.2, 0.1]);
    const [added, modified, removed] = filing.diff?.blocks ?? [];
    expect([added.newParagraphs, added.similarity, added.oldExcerpt]).toEqual([1, null, null]);
    expect([modified.similarity, modified.oldExcerpt, modified.newExcerpt]).toEqual([0.6, "Before", "After"]);
    expect(removed.newExcerpt).toBeNull();
    expect(result.data[1].diff).toBeUndefined();
  });

  it("keeps a withheld diff absent", async () => {
    serve(cases.preview);
    const result = await client.stocks.getWhatChanged("EX");
    request("stocks/EX/what-changed");
    expect(result.data[0].diff).toBeUndefined();
    expect(result.withheldFields).toEqual(["data[].diff"]);
  });
});

/** Keys of a response body that `Model` does not declare, at any depth. */
type Undeclared<Body, Model> = Body extends readonly (infer B)[]
  ? Undeclared<B, Model extends readonly (infer M)[] ? M : never>
  : Body extends object
    ? { [K in keyof Body & string]-?: K extends keyof Model ? Undeclared<Body[K], NonNullable<Model[K]>> : K }[keyof Body & string]
    : never;

/** Entity row keys the API still sends and the client drops. */
type Retiring = "id" | "iconUrl";

describe("Consumer Pulse types", () => {
  // Types are erased at runtime, so `npm run typecheck` is what checks this block.
  it("declare every key the API sends, under the name it sends", () => {
    expectTypeOf<Undeclared<typeof cases.trending, PulseTrending>>().toEqualTypeOf<"futureField">();
    expectTypeOf<Undeclared<typeof cases.stockProducts, PulseStockProducts>>().toEqualTypeOf<"futureField" | "newField">();
    expectTypeOf<Undeclared<typeof cases.stockProductsPreview, PulseStockProducts>>().toEqualTypeOf<never>();
    expectTypeOf<Undeclared<typeof cases.companySocial, PulseCompanySocial>>().toEqualTypeOf<"futureField">();
    expectTypeOf<Undeclared<typeof cases.companySocialPreview, PulseCompanySocial>>().toEqualTypeOf<never>();
    expectTypeOf<Undeclared<typeof cases.entities, PulseEntities>>().toEqualTypeOf<"futureField" | "newField">();
    expectTypeOf<Undeclared<typeof cases.discoveries, PulseDiscoveries>>().toEqualTypeOf<"futureField">();
    expectTypeOf<Undeclared<typeof cases.getEntity, EntityDetail>>().toEqualTypeOf<"futureField" | Retiring>();
    expectTypeOf<Undeclared<typeof cases.getEntityPerson, EntityDetail>>().toEqualTypeOf<Retiring>();
    expectTypeOf<Undeclared<typeof cases.getEntityCompany, EntityDetail>>().toEqualTypeOf<Retiring>();
    expectTypeOf<Undeclared<typeof cases.getWhatChanged, WhatChanged>>().toEqualTypeOf<"futureField">();
    expectTypeOf<Undeclared<typeof cases.preview, WhatChanged>>().toEqualTypeOf<"futureField">();
  });

  it("accept the nulls the API sends", () => {
    const trending: PulseTrending = cases.trending;
    const products: PulseStockProducts = cases.stockProducts;
    const entities: PulseEntities = cases.entities;
    const discoveries: PulseDiscoveries = cases.discoveries;
    const details: EntityDetail[] = [cases.getEntity, cases.getEntityPerson, cases.getEntityCompany];
    const filings: WhatChanged[] = [cases.getWhatChanged, cases.preview];
    // An imported series point widens to (string | number)[], so products are checked by attention.
    const social: Omit<PulseCompanySocial, "products"> = cases.companySocial;
    const attention: PulseCompanySocial["attention"][] = cases.companySocial.products.map((p) => p.attention);
    expect([trending, products, entities, discoveries, ...details, ...filings, social, ...attention]).not.toContain(undefined);
  });
});
