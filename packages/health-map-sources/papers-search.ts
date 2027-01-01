import "server-only";

import {
  runGuidelineSearch,
  type GuidelineSearchPorts,
} from "@/packages/guidelines/search";
import type { SessionScope } from "@/packages/query-tools/scope";

import type { PaperHit, PaperSearch } from "./papers";

/**
 * The real search behind `relatedReading`: the guideline search we already
 * have, over the stored guidelines, audited as every guideline search is. The
 * topic is embedded by the configured Ollama, which may run on another
 * machine; the search's own checks and ledger cover that. It receives only the
 * checked topic. `ports` is for tests.
 */
export const guidelinePaperSearch =
  (scope: SessionScope, k = 3, ports?: GuidelineSearchPorts): PaperSearch =>
  async (topic) =>
    (await runGuidelineSearch(scope, { query: topic, k }, ports)).map(
      (hit): PaperHit => ({
        title: hit.title,
        year: hit.year,
        doi: hit.doi.length > 0 ? hit.doi : null,
        url: hit.url.length > 0 ? hit.url : null,
        kind: "Guideline",
        passage: hit.passage,
      }),
    );
