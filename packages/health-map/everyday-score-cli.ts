/**
 * bun packages/health-map/everyday-score-cli.ts [tuning|held-out|all] [strict|loose]
 *
 * Prints how many everyday questions Open the map gets right, and each miss.
 */
import { EVERYDAY_QUESTIONS } from "./everyday-questions";
import { scoreQuestion } from "./everyday-score";

const which = process.argv[2] ?? "tuning";
const set = EVERYDAY_QUESTIONS.filter((q) =>
  which === "all" ? true : which === "held-out" ? q.heldOut : !q.heldOut,
);
const mode = process.argv[3] === "loose" ? "loose" : "strict";
const scored = set.map((q) => scoreQuestion(q, mode));
console.warn(
  `${which} (${mode}): ${scored.filter((s) => s.pass).length} of ${scored.length}`,
);
for (const s of scored.filter((r) => !r.pass)) {
  console.warn(
    `  miss: ${s.question.question}  expected [${s.question.expect.join(", ")}]  got [${s.got.join(", ")}]`,
  );
}
