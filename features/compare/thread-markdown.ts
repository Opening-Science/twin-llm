import { imagesNotKeptLabel } from "@/infrastructure/chat-images";
import { helpSentence } from "@/infrastructure/crisis-help";
import { formatDate } from "@/infrastructure/format-measure";
import {
  DECLINED_SENTENCE,
  GBD_HEADING,
  GUIDELINE_ATTRIBUTION_LINE,
  GUIDELINE_HEADING,
  KNOWLEDGE_ATTRIBUTION_LINE,
  KNOWLEDGE_HEADING,
  LITERATURE_ATTRIBUTION_LINE,
  LITERATURE_HEADING,
} from "@/infrastructure/response-document/copy";
import {
  frameFooterMarkdown,
  frameHeaderMarkdown,
} from "@/infrastructure/gbd-profile-frame";
import { readableTitle } from "@/infrastructure/readable-title";
import { citedValueLine } from "@/infrastructure/wearable-provenance";

import {
  finishedAnswer,
  helpAskedFor,
  isDeclined,
  isUnchecked,
  isWithheld,
  OWN_ANSWER_HEADING,
  stoppedAnswerText,
} from "./answer-text";
import type { AnswerState, TurnState } from "./conversation";
import { panelContent } from "./evidence-lines";
import { displayText } from "./screen-rules";
import { lookupLine, sharedMeasureNames } from "./tool-cards";
import {
  DEFAULT_UNCHECKED_ANSWERS,
  UNCHECKED_NOTE,
  type UncheckedAnswers,
} from "./unchecked-answers";

/**
 * A saved thread as Markdown (SPEC 9.1, 9.2): the one export text that the
 * FHIR document and the print page are built from, and the text the
 * stored-value check reads. Stored metric keys appear here and nowhere on
 * screen; nothing else that the screen keeps back (text before the Answer
 * section, a withheld answer) is written. An answer shown without a source
 * carries the same note as on screen. A prompt sent with images says only
 * "1 image, not kept" (or the number), in every format built from this.
 */

export const EXPORT_DISCLAIMER =
  "For research use and visualisation only: model output, not medical advice.";

const STOPPED_LINE = "_Stopped before it finished._";
const STREAMING_LINE = "_Still being written when this was exported._";
const HIDDEN_LINE = "_Hidden: TwinLLM found no data or source behind this answer._";
const DECLINED_LINE = `_Hidden: ${DECLINED_SENTENCE}_`;
const NO_ANSWER_LINE = "_No written answer._";
const UNCHECKED_LINE = `_${UNCHECKED_NOTE}_`;
const SCHEDULED_LINE = "_Asked by a scheduled task._";

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** "1 Oct 2026" for an ISO day. */
const exportDay = (day: string): string => formatDate(day);

const evidenceLines = (answer: AnswerState): string[] => {
  const chips = answer.attribution ?? [];
  if (chips.length > 0) {
    return [
      "",
      "Evidence:",
      ...chips.map((chip) => {
        const unit = chip.unit === undefined || chip.unit === "" ? "" : ` ${chip.unit}`;
        const line = citedValueLine(chip);
        return `- ${chip.label} ${String(chip.value)}${unit}${line === null ? "" : ` · ${line}`} (\`${chip.metricKey}\`)`;
      }),
    ];
  }
  const keys = answer.document?.data_basis.evidence_keys ?? [];
  return keys.length === 0 ? [] : ["", "Evidence:", ...keys.map((key) => `- \`${key}\``)];
};

/** One titled list with the note the panel prints under it; nothing when empty. */
const listSection = (
  heading: string,
  lines: readonly string[],
  note: string,
): string[] =>
  lines.length === 0
    ? []
    : ["", `${heading}:`, ...lines.map((line) => `- ${line}`), "", `_${note}_`];

/** The references and population values the evidence panel lists, in its order and words. */
const referenceLines = (answer: AnswerState): string[] => {
  const content = panelContent({
    reasoning: null,
    attribution: [],
    document: answer.document ?? null,
    withheld: false,
  });
  return [
    ...listSection(GUIDELINE_HEADING, content.guidelines, GUIDELINE_ATTRIBUTION_LINE),
    ...listSection(KNOWLEDGE_HEADING, content.knowledge, KNOWLEDGE_ATTRIBUTION_LINE),
    ...listSection(LITERATURE_HEADING, content.literature, LITERATURE_ATTRIBUTION_LINE),
    ...(content.gbdAttribution === null
      ? []
      : listSection(GBD_HEADING, content.gbd, content.gbdAttribution)),
  ];
};

const answerBody = (answer: AnswerState, unchecked: UncheckedAnswers): string[] => {
  if (answer.stopped === true) {
    const written = stoppedAnswerText(answer.text);
    return [...(written === "" ? [] : [written, ""]), STOPPED_LINE];
  }
  if (answer.status === "FAILED") {
    return [`_Refused or failed: ${answer.refusal ?? "no answer"}_`];
  }
  if (answer.status === "STREAMING") return [STREAMING_LINE];
  if (isWithheld(answer.document, unchecked)) {
    return [isDeclined(answer.document) ? DECLINED_LINE : HIDDEN_LINE];
  }
  const finished = finishedAnswer(answer.text);
  const frame = answer.profileFrame ?? null;
  return [
    ...(isUnchecked(answer.document, unchecked) ? [UNCHECKED_LINE, ""] : []),
    ...(frame === null ? [] : frameHeaderMarkdown(frame)),
    finished.answer === "" ? NO_ANSWER_LINE : finished.answer,
    ...(finished.uncertainty === null
      ? []
      : ["", `**Uncertainty.** ${finished.uncertainty}`]),
    ...evidenceLines(answer),
    ...referenceLines(answer),
    ...(frame === null ? [] : frameFooterMarkdown(frame)),
  ];
};

/** The help card the model asked for, as the column shows it above the answer. */
const helpLines = (answer: AnswerState, prompt: string): string[] => {
  if (answer.refusal !== undefined || answer.status === "STREAMING") return [];
  const help = helpAskedFor(answer.text, prompt);
  return help === null ? [] : [helpSentence(help), "", `**${OWN_ANSWER_HEADING}**`, ""];
};

const answerBlock = (
  answer: AnswerState,
  prompt: string,
  unchecked: UncheckedAnswers,
): string[] => {
  const tools = answer.tools ?? [];
  const names = sharedMeasureNames(tools);
  return [
    `### ${answer.modelName}`,
    "",
    ...(tools.length === 0
      ? []
      : ["Lookups:", ...tools.map((card) => lookupLine(card, names)), ""]),
    ...helpLines(answer, prompt),
    ...answerBody(answer, unchecked),
    "",
  ];
};

/**
 * The person's bubble: its skill, then its text (a starter's short text, else
 * the prompt). A prompt sent with images says only how many there were ("1
 * image, not kept"): never their type, size, hash or name, which stay in the
 * audit chain. A prompt of images only has that as its heading.
 */
const turnHeading = (turn: TurnState, index: number): string[] => {
  const text =
    `${turn.skill ? `/${turn.skill} ` : ""}${oneLine(displayText(turn))}`.trim();
  const count = turn.imageCount ?? 0;
  const images = count > 0 ? imagesNotKeptLabel(count) : null;
  return [
    `## ${String(index + 1)}. ${text === "" ? (images ?? "") : text}`,
    "",
    ...(images === null || text === "" ? [] : [`_${images}._`, ""]),
    ...(turn.scheduled === true ? [SCHEDULED_LINE, ""] : []),
  ];
};

export type ExportableThread = Readonly<{ title: string; turns: readonly TurnState[] }>;

export const threadMarkdown = (
  thread: ExportableThread,
  today: string,
  unchecked: UncheckedAnswers = DEFAULT_UNCHECKED_ANSWERS,
): string => {
  const lines = [
    `# ${readableTitle(thread.title)}`,
    "",
    `Exported from TwinLLM on ${exportDay(today)}. ${EXPORT_DISCLAIMER}`,
    "",
    ...thread.turns.flatMap((turn, index) => [
      ...turnHeading(turn, index),
      ...turn.answers.flatMap((answer) => answerBlock(answer, turn.prompt, unchecked)),
    ]),
  ];
  return `${lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd()}\n`;
};

const FILE_NAME_MAX = 60;

/** The readable title as a file name stem: lower case, dashes, whole words, at most 60. */
export const exportSlug = (title: string): string => {
  const slug = readableTitle(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= FILE_NAME_MAX) return slug === "" ? "thread" : slug;
  const cut = slug.slice(0, FILE_NAME_MAX + 1);
  const atWord = cut.lastIndexOf("-");
  const stem = (atWord > 0 ? cut.slice(0, atWord) : slug.slice(0, FILE_NAME_MAX)).replace(
    /-+$/g,
    "",
  );
  return stem === "" ? "thread" : stem;
};

export const markdownFileName = (title: string): string => `${exportSlug(title)}.md`;
