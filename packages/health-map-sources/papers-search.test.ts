// The guideline search behind related reading, with a stand-in for the model
// and the database. Synthetic guidelines only.
import { beforeEach, describe, expect, test } from "bun:test";

import type { PrismaClient } from "@/generated/prisma/client";
import type { AppendInput } from "@/packages/audit/append";
import { resetGuidelineCollectorForTests } from "@/packages/guidelines/collector";
import { GUIDELINE_AUDIT_TOOL } from "@/packages/guidelines/constants";
import type {
  GuidelineJoinedRow,
  GuidelineSearchPorts,
} from "@/packages/guidelines/search";

import { genesView } from "./genes";
import { relatedReading } from "./papers";
import { guidelinePaperSearch } from "./papers-search";

const scope = {
  actor: "actor-map-1",
  sessionId: "turn-map-1",
  mode: "synthetic" as const,
};

const row = (over: Partial<GuidelineJoinedRow> = {}): GuidelineJoinedRow => ({
  id: "chunk-1",
  sectionHeading: "Synthetic section",
  recommendationId: null,
  recClass: null,
  evidenceLevel: null,
  page: null,
  text: "A synthetic passage.",
  documentId: "synthetic-1",
  title: "Synthetic guideline",
  year: 2025,
  society: "Synthetic Society",
  doi: "10.0000/synthetic.1",
  url: "https://example.org/synthetic-1",
  licence: "cc-by-4.0",
  ingestMode: "full_text",
  source: "guideline",
  ...over,
});

const portsWith = (
  rows: readonly GuidelineJoinedRow[],
  embedding: number[] | null = [0.1],
) => {
  const embedded: string[] = [];
  const asked: number[] = [];
  const audited: AppendInput[] = [];
  const ports: GuidelineSearchPorts = {
    embed: async (query) => {
      embedded.push(query);
      return embedding;
    },
    search: async (_embedding, k) => {
      asked.push(k);
      return rows.slice(0, k);
    },
    append: async (_db, input) => {
      audited.push(input);
      return { seq: 1n, hash: "h", argsSha256: "a", resultSha256: "b" };
    },
    database: () => ({}) as PrismaClient,
  };
  return { ports, embedded, asked, audited };
};

beforeEach(() => resetGuidelineCollectorForTests());

describe("the guideline search behind related reading", () => {
  test("sends the topic as it is, asks for three passages and is audited once", async () => {
    const { ports, embedded, asked, audited } = portsWith([row()]);
    const hits = await guidelinePaperSearch(scope, undefined, ports)("Caffeine sleep");
    expect(hits).toEqual([
      {
        title: "Synthetic guideline",
        year: 2025,
        doi: "10.0000/synthetic.1",
        url: "https://example.org/synthetic-1",
        kind: "Guideline",
        passage: "A synthetic passage.",
      },
    ]);
    expect(embedded).toEqual(["Caffeine sleep"]);
    expect(asked).toEqual([3]);
    expect(audited).toHaveLength(1);
    expect(audited[0]).toMatchObject({
      actor: scope.actor,
      sessionId: scope.sessionId,
      tool: GUIDELINE_AUDIT_TOOL,
      args: { query: "Caffeine sleep", k: 3 },
      rowCount: 1,
    });
  });

  test("an empty DOI or address becomes null, and a cite-only guideline gives no passage", async () => {
    const { ports } = portsWith([row({ doi: "", url: "", ingestMode: "cite_only" })]);
    const [hit] = await guidelinePaperSearch(scope, 3, ports)("Caffeine sleep");
    expect(hit).toMatchObject({ doi: null, url: null, passage: null });
  });

  test("when the topic cannot be embedded there is nothing to read, and the try is audited", async () => {
    const { ports, asked, audited } = portsWith([row()], null);
    expect(await guidelinePaperSearch(scope, 3, ports)("Caffeine sleep")).toEqual([]);
    expect(asked).toEqual([]);
    expect(audited).toHaveLength(1);
  });

  test("from a gene link, only the two labels reach the model: no rsID, gene code or value", async () => {
    const { dots, links } = genesView();
    const link = links.find((entry) => entry.id === "gene-rs4988235");
    if (link === undefined) throw new Error("the lactase link is missing");
    const { ports, embedded } = portsWith([row()]);
    const result = await relatedReading(
      link,
      dots,
      guidelinePaperSearch(scope, 3, ports),
    );
    expect(embedded).toEqual(["Lactase persistence variant Milk sugar digestion"]);
    expect(result).toEqual({
      ok: true,
      related: [
        {
          label: "Guideline: Synthetic guideline (2025)",
          ref: "https://doi.org/10.0000/synthetic.1",
          passage: "A synthetic passage.",
        },
      ],
    });
  });
});
