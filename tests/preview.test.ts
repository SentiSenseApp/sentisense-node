import { expect, expectTypeOf, it } from "vitest";
import SentiSense from "../src/index.js";
import type {
  InsightPreviewResponse, InstitutionListResponse, PoliticianDirectoryResponse,
  PreviewResponse, TrackerSnapshotResponse,
} from "../src/index.js";

type Envelope = PreviewResponse<unknown> | TrackerSnapshotResponse | InsightPreviewResponse
  | InstitutionListResponse | PoliticianDirectoryResponse;

it("preserves withheld paths, an empty list or an absent field", async () => {
  expectTypeOf<Envelope["withheldFields"]>().toEqualTypeOf<string[] | undefined>();
  for (const withheldFields of [["data"], [], undefined]) {
    const preview: PreviewResponse<never[]> = {
      isPreview: true, previewReason: "PRO_REQUIRED", withheldFields, data: [],
    };
    const client = new SentiSense({
      apiKey: "ssk_test",
      fetch: async () => new Response(JSON.stringify(preview)),
    });
    expect((await client.insider.getTrades("NVDA")).withheldFields).toEqual(withheldFields);
  }
});

it("accepts new reason strings and keeps null for full responses", () => {
  const reasons: PreviewResponse<unknown>["previewReason"][] = ["PRO_REQUIRED", "NEW_REASON", null];
  expectTypeOf<TrackerSnapshotResponse["previewReason"]>().toEqualTypeOf<typeof reasons[number]>();
  expectTypeOf<InstitutionListResponse["previewReason"]>().toEqualTypeOf<typeof reasons[number]>();
  expectTypeOf<PoliticianDirectoryResponse["previewReason"]>().toEqualTypeOf<typeof reasons[number]>();
  expectTypeOf<InsightPreviewResponse["previewReason"]>().toMatchTypeOf<string>();
  expectTypeOf<string>().toMatchTypeOf<InsightPreviewResponse["previewReason"]>();
});
