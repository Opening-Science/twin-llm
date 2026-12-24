/**
 * bun packages/health-map/everyday-score.ts [tuning|held-out|all]
 *
 * Scores Open the map on the everyday questions: a question passes when every
 * expected dot opens as fitting it (not as context), or, for an off-topic
 * question, when nothing opens. Prints the score and each miss.
 */
import { EVERYDAY_QUESTIONS, type EverydayQuestion } from "./everyday-questions";
import { madeUpPersonMap } from "./made-up-person";
import { openMap } from "./open-map";

export type Scored = Readonly<{
  question: EverydayQuestion;
  pass: boolean;
  got: string[];
}>;

export const scoreQuestion = (question: EverydayQuestion): Scored => {
  const opened = openMap(madeUpPersonMap(), { question: question.question });
  const fitting = opened.dots
    .map((dot) => dot.id)
    .filter((id) => !opened.context.includes(id));
  const pass =
    question.expect.length === 0
      ? !opened.matched
      : opened.matched && question.expect.every((id) => fitting.includes(id));
  return { question, pass, got: opened.matched ? fitting : [] };
};

if (import.meta.main) {
  const which = process.argv[2] ?? "tuning";
  const set = EVERYDAY_QUESTIONS.filter((q) =>
    which === "all" ? true : which === "held-out" ? q.heldOut : !q.heldOut,
  );
  const scored = set.map(scoreQuestion);
  console.log(`${which}: ${scored.filter((s) => s.pass).length} of ${scored.length}`);
  for (const s of scored.filter((r) => !r.pass)) {
    console.log(
      `  miss: ${s.question.question}  expected [${s.question.expect.join(", ")}]  got [${s.got.join(", ")}]`,
    );
  }
}
