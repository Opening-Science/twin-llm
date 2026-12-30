import { formatDate } from "@/infrastructure/format-measure";
import type { HealthMap, MapDot, MapLink } from "@/packages/health-map/shape";

import {
  confidenceWords,
  KIND_WORDS,
  linkDateWords,
  type LinkNext,
  meaningOf,
  sizeWords,
  SUGGESTED_WORDS,
} from "./map-screen-model";

/**
 * The health map's answer-first part (docs/health-map.md): five everyday
 * Daily life questions about the synthetic person. Each leads
 * with a one or two sentence answer, then the links behind it as a short
 * path, each step saying why it is there and how sure it is.
 *
 * The answers are written for the synthetic person's map and checked against
 * it by the tests: every link a step names exists and is in Daily life, no
 * answer says one thing causes another, and an answer that rests on a
 * suggestion says "Not known yet". Each step says what was seen, how much
 * and what to look at next (`size`, `next`).
 */

export type DailyQuestion = Readonly<{
  id: string;
  question: string;
  answer: string;
  /** The links behind the answer, in reading order. */
  linkIds: readonly string[];
}>;

export const DAILY_QUESTIONS: readonly DailyQuestion[] = [
  {
    id: "short-sleep",
    question: "Why was my sleep shorter on some nights?",
    answer: "Late training and exam week both go with your shorter nights.",
    linkIds: ["late-training~sleep-length", "exam-week~sleep-length"],
  },
  {
    id: "training-hrv",
    question: "Does late training lower my heart rate variability?",
    answer:
      "Not directly, as far as the map shows. Late training goes with shorter sleep, and short nights go with lower heart rate variability.",
    linkIds: ["late-training~sleep-length", "sleep-length~hrv"],
  },
  {
    id: "steps-heart",
    question: "Do more steps go with a lower resting heart rate?",
    answer:
      "Yes, in your data: the morning after more than 8,000 steps, your resting heart rate was lower.",
    linkIds: ["daily-steps~resting-heart-rate"],
  },
  {
    id: "exam-week",
    question: "Did exam week change my sleep?",
    answer:
      "It went with shorter sleep. Whether your sleep came back after the exams is still an open question.",
    linkIds: ["exam-week~sleep-length"],
  },
  {
    id: "sleep-glucose",
    question: "Does my sleep affect my morning glucose?",
    answer:
      "Not known yet. A model suggested a link, but it rests on only 9 mornings and is not accepted, so no answer uses it.",
    linkIds: ["sleep-length~morning-glucose"],
  },
];

/** "Added by you, 16 Nov 2026 to 22 Nov 2026": a dot the person logged themselves. */
export const addedWords = (dot: MapDot): string | null => {
  const added = (
    dot as MapDot & {
      addedByPerson?: {
        at: string;
        window: { start: string; end: string } | null;
      } | null;
    }
  ).addedByPerson;
  if (added === undefined || added === null) return null;
  return added.window === null
    ? `Added by you, ${formatDate(added.at)}`
    : `Added by you, ${formatDate(added.window.start)} to ${formatDate(added.window.end)}`;
};

export type PathStepView = Readonly<{
  link: MapLink;
  from: MapDot;
  to: MapDot;
  kindWords: string;
  /** What was seen. */
  why: string;
  /** How much, or that the data has no size. */
  size: string;
  /** What to look at next, when the map has it. */
  next: LinkNext | null;
  sure: string;
  dates: string;
}>;

/** A question's steps, read from the map; a link the map lacks is left out. */
export const questionSteps = (
  map: HealthMap,
  question: DailyQuestion,
): readonly PathStepView[] =>
  question.linkIds.flatMap((id) => {
    const link = map.links.find((each) => each.id === id);
    const from = map.dots.find((dot) => dot.id === link?.from);
    const to = map.dots.find((dot) => dot.id === link?.to);
    if (link === undefined || from === undefined || to === undefined) return [];
    return [
      {
        link,
        from,
        to,
        kindWords: link.accepted
          ? KIND_WORDS[link.kind]
          : `${SUGGESTED_WORDS} · ${KIND_WORDS[link.kind]}`,
        why: link.text,
        size: sizeWords(meaningOf(link), link.kind),
        next: meaningOf(link).next,
        sure: confidenceWords(link),
        dates: linkDateWords(link),
      },
    ];
  });

/** The question a link asks for, or the first. */
export const parseQuestion = (value: string | undefined): DailyQuestion =>
  DAILY_QUESTIONS.find((each) => each.id === value) ??
  (DAILY_QUESTIONS[0] as DailyQuestion);
