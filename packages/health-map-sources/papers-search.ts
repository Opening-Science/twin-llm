import "server-only";

import { runGuidelineSearch } from "@/packages/guidelines/search";
import type { SessionScope } from "@/packages/query-tools/scope";

import type { PaperHit, PaperSearch } from "./papers";

/**
 * The real search behind `attachPapers`: the local guideline search we
 * already have (embedding on this machine, passage kept), audited as every
 * guideline search is. It receives only the checked topic.
 */
export const guidelinePaperSearch =
  (scope: SessionScope, k = 3): PaperSearch =>
  async (topic) =>
    (await runGuidelineSearch(scope, { query: topic, k })).map((hit): PaperHit => ({
      title: hit.title,
      year: hit.year,
      doi: hit.doi.length > 0 ? hit.doi : null,
      url: hit.url.length > 0 ? hit.url : null,
      kind: "Guideline",
      passage: hit.passage,
    }));
