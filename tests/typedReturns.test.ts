import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import SentiSense from "../src/index.js";
import type {
  HistoricalRevenuePoint,
  InstitutionOptionPosition,
  StoryTimelineEntry,
} from "../src/index.js";

/**
 * Every public resource method names the shape it resolves to.
 *
 * `Promise<unknown>`, `Promise<any>` and `Promise<Record<string, unknown>>` tell a caller
 * nothing about the response, so each caller has to cast and a changed shape goes unnoticed.
 * This reads the declared return type of every public method in `src/resources/*.ts` and fails,
 * listing the offenders, when one of them is untyped. The second half reads typed keys off the
 * three methods that used to resolve to `unknown`; `npm run typecheck` checks this file, so a
 * return that went back to `unknown` fails there too.
 */

const repoRoot = new URL("../", import.meta.url);

const UNTYPED = /^Promise<\s*(?:unknown|any|Record<\s*string\s*,\s*(?:unknown|any)\s*>)\s*>$/;
const UNTYPED_INSIDE = /PreviewResponse<\s*(?:unknown|any|Record<\s*string\s*,\s*(?:unknown|any)\s*>)\s*>/;

/** Methods allowed to keep an untyped return, each with a one-line reason. Keep it empty. */
const ALLOWED: Record<string, string> = {};

interface Finding {
  key: string;
  returnType: string;
}

/** Public methods of exported classes in `source` whose declared return type is untyped. */
export function findUntypedReturns(file: string, source: string): Finding[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const findings: Finding[] = [];
  for (const statement of sf.statements) {
    if (!ts.isClassDeclaration(statement) || !statement.name) continue;
    const exported = (ts.getModifiers(statement) ?? []).some(
      (m) => m.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (!exported) continue;
    for (const member of statement.members) {
      if (!ts.isMethodDeclaration(member) || !member.name) continue;
      const hidden = (ts.getModifiers(member) ?? []).some(
        (m) => m.kind === ts.SyntaxKind.PrivateKeyword || m.kind === ts.SyntaxKind.ProtectedKeyword,
      );
      const name = member.name.getText(sf);
      if (hidden || name.startsWith("_") || name.startsWith("#")) continue;
      const returnType = member.type ? member.type.getText(sf).replace(/\s+/g, " ") : "(none declared)";
      if (!member.type || UNTYPED.test(returnType) || UNTYPED_INSIDE.test(returnType)) {
        findings.push({ key: `${file} ${statement.name.text}.${name}`, returnType });
      }
    }
  }
  return findings;
}

function scanResources(): Finding[] {
  const dir = fileURLToPath(new URL("src/resources/", repoRoot));
  return readdirSync(dir)
    .filter((name) => name.endsWith(".ts"))
    .sort()
    .flatMap((name) =>
      findUntypedReturns(`src/resources/${name}`, readFileSync(`${dir}${name}`, "utf8")),
    );
}

describe("typed returns", () => {
  it("scans the resource classes", () => {
    const dir = fileURLToPath(new URL("src/resources/", repoRoot));
    const methods = readdirSync(dir)
      .filter((name) => name.endsWith(".ts"))
      .map((name) => readFileSync(`${dir}${name}`, "utf8").match(/^\s+async \w+\(/gm)?.length ?? 0)
      .reduce((a, b) => a + b, 0);
    expect(methods, "method enumeration broke; the gate is not running").toBeGreaterThan(60);
  });

  it("every public method names the shape it resolves to", () => {
    const offending = scanResources().filter((finding) => !(finding.key in ALLOWED));
    const listed = offending.map((f) => `  ${f.key}: ${f.returnType}`).join("\n");
    expect(
      offending,
      `These public methods resolve to an untyped value:\n${listed}\n` +
        "Declare an interface for the response (field names from the API docs) and return it.",
    ).toEqual([]);
  });

  it("every ALLOWED entry is still needed", () => {
    const found = new Set(scanResources().map((finding) => finding.key));
    const stale = Object.keys(ALLOWED).filter((key) => !found.has(key));
    expect(stale, `Remove these ALLOWED entries: ${stale.join(", ")}`).toEqual([]);
  });

  it("flags untyped returns and passes typed ones", () => {
    const fixture = [
      "export class Sample {",
      "  async a(): Promise<unknown> { return null; }",
      "  async b(): Promise<any> { return null; }",
      "  async c(): Promise<Record<string, unknown>> { return {}; }",
      "  async d(): Promise<PreviewResponse<unknown>> { return null as never; }",
      "  async e() { return 1; }",
      "  async f(): Promise<Story[]> { return []; }",
      "  async g(): Promise<PreviewResponse<Record<string, StockImage>>> { return null as never; }",
      "  private async h(): Promise<unknown> { return null; }",
      "  get(): Promise<MarketMood>;",
      "  async get(): Promise<MarketMood> { return null as never; }",
      "}",
      "class Internal {",
      "  async x(): Promise<unknown> { return null; }",
      "}",
    ].join("\n");
    const keys = findUntypedReturns("fixture.ts", fixture).map((f) => f.key);
    expect(keys).toEqual([
      "fixture.ts Sample.a",
      "fixture.ts Sample.b",
      "fixture.ts Sample.c",
      "fixture.ts Sample.d",
      "fixture.ts Sample.e",
    ]);
  });
});

// ── The three methods that used to resolve to `unknown` ──────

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

describe("typed returns read without a cast", () => {
  it("documents.getStoryDetail", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        id: "c1",
        createdAt: 1764000000000,
        lastUpdatedAt: null,
        title: "Example story",
        narrativeBody: "Body [doc1]",
        citationLinks: { doc1: "https://example.com/a" },
        bullishView: "",
        aspectPerspectives: [
          {
            aspectName: "Guidance",
            aspectType: "PRIMARY",
            bullishView: { hook: "h", risksOrCatalysts: ["c"], conclusion: "k", confidence: 0.7 },
            bearishView: { hook: "", risksOrCatalysts: [], conclusion: "", confidence: 0 },
          },
        ],
        eventTypes: [{ type: "EARNINGS", share: 0.6 }],
        relatedEntities: [
          { entityId: "e1", name: "Example", ticker: null, type: "PERSON", isPrimary: false, frequency: null },
        ],
        primaryCategory: null,
        primaryPublisher: null,
        storySource: "AI",
        isLive: false,
        timeline: [{ publishedAt: 1764000000000, updateType: "INITIAL", content: "First" }],
      }),
    );
    const story = await client.documents.getStoryDetail("c1");
    const title: string = story.title;
    const link: string | undefined = story.citationLinks.doc1;
    const hook: string = story.aspectPerspectives[0].bullishView.hook;
    const share: number | undefined = story.eventTypes?.[0].share;
    const ticker: string | null = story.relatedEntities[0].ticker;
    const update: StoryTimelineEntry = story.timeline[0];
    // The API sends these three as null on most stories, so the types must allow it.
    expectTypeOf(story.primaryCategory).toEqualTypeOf<string | null>();
    expectTypeOf(story.primaryPublisher).toEqualTypeOf<string | null>();
    expectTypeOf(story.relatedEntities[0].frequency).toEqualTypeOf<number | null>();
    const category = story.primaryCategory;
    const publisher = story.primaryPublisher;
    const frequency = story.relatedEntities[0].frequency;
    expect([title, link, hook, share, ticker, update.publishedAt, story.bullishView]).toEqual([
      "Example story",
      "https://example.com/a",
      "h",
      0.6,
      null,
      1764000000000,
      "",
    ]);
    expect([category, publisher, frequency]).toEqual([null, null, null]);
  });

  it("institutional.getInstitutionDetail", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        isPreview: false,
        previewReason: null,
        data: {
          filerCik: "0000000001",
          displayName: "Example Capital",
          positionsHeld: 2,
          holdings: [{ ticker: "AAA", valueUsd: 100, portfolioWeight: 60 }],
          optionPositions: [{ ticker: "BBB", putCall: "PUT", valueUsd: 50, shares: 10, changeType: "NEW" }],
          successor: { filerCik: "0000000002", displayName: "Example Holdings", urlSlug: "Example-Holdings" },
        },
      }),
    );
    const result = await client.institutional.getInstitutionDetail("Example-Capital");
    const held: number | undefined = result.data.positionsHeld;
    const firstHolding: string | null | undefined = result.data.holdings?.[0].ticker;
    const leg: InstitutionOptionPosition | undefined = result.data.optionPositions?.[0];
    const slug: string | null | undefined = result.data.successor?.urlSlug;
    expect([result.isPreview, held, firstHolding, leg?.putCall, slug]).toEqual([
      false,
      2,
      "AAA",
      "PUT",
      "Example-Holdings",
    ]);
  });

  it("stocks.getHistoricalRevenue", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        ticker: "AAPL",
        timeframe: "quarterly",
        count: 1,
        reason: null,
        dataSource: "",
        dataPoints: [
          {
            fiscalPeriod: "Q4",
            fiscalYear: "2026",
            endDate: "2026-09-26",
            filingDate: "2026-10-30",
            revenue: 1000,
            grossProfit: 400,
            operatingIncome: 300,
            netIncome: 250,
            eps: 1.5,
            reportedCurrency: "USD",
          },
        ],
      }),
    );
    const series = await client.stocks.getHistoricalRevenue("AAPL");
    const point: HistoricalRevenuePoint = series.dataPoints[0];
    const revenue: number | null = point.revenue;
    const count: number = series.count;
    expect(mockFetch.mock.calls[0][0] as string).toContain(
      "/api/v1/stocks/fundamentals/historical/revenue?ticker=AAPL",
    );
    expect([count, revenue, point.eps, point.endDate, series.reason]).toEqual([1, 1000, 1.5, "2026-09-26", null]);
  });
});
