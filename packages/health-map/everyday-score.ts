/**
 * Scores Open the map on the everyday questions: a question passes when every
 * expected dot opens as fitting it (not as context), or, for an off-topic
 * question, when nothing opens. Prints the score and each miss.
 */
import type { EverydayQuestion } from "./everyday-questions";
import { syntheticPersonMap } from "./synthetic-person";
import { openMap } from "./open-map";

export type Scored = Readonly<{
  question: EverydayQuestion;
  pass: boolean;
  got: string[];
}>;

/**
 * `loose` (the first scoring) counts neighbours as fitting; `strict` counts
 * only the dots the question itself names (`fits`).
 */
export const scoreQuestion = (
  question: EverydayQuestion,
  mode: "loose" | "strict" = "strict",
): Scored => {
  const opened = openMap(syntheticPersonMap(), { question: question.question });
  const fitting =
    mode === "strict"
      ? [...opened.fits]
      : opened.dots.map((dot) => dot.id).filter((id) => !opened.context.includes(id));
  const pass =
    question.expect.length === 0
      ? !opened.matched
      : opened.matched && question.expect.every((id) => fitting.includes(id));
  return { question, pass, got: opened.matched ? fitting : [] };
};
