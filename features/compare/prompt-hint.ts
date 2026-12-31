import { readsLine } from "@/features/commands/registry";

/**
 * The one centred line under the composer (SPEC 3.3, item 3): the first rule
 * that applies wins. Pure; the prompt bar reads it into a polite live region.
 */

export type HintInput = Readonly<{
  /** The skill the draft starts with, if any. */
  skill: Readonly<{ name: string; reads: readonly string[] }> | null;
  incognito: boolean;
  /** Some model runs on this machine. */
  anyLocal: boolean;
  /** The thread's last rows: how many dropped from the catalog, how many remain. */
  dropped: Readonly<{ dropped: number; remaining: number }> | null;
  /** What the mode is missing. */
  problem: string | null;
  /** The mode's one-line description. */
  modeLine: string;
  /** The mode's name, as its chip shows it. */
  modeLabel: string;
}>;

export const INCOGNITO_HINT =
  "Incognito: only models on this computer, and the chat isn't saved.";
export const INCOGNITO_NOWHERE =
  "Incognito needs a model on this computer, and TwinLLM isn't using one right now.";

/** Said when none of the thread's models is left; the chat has already moved to a mode. */
const ALL_DROPPED = "This thread's models are no longer offered.";

/**
 * With none left the chat has already fallen back to a mode that answers, so
 * the line says so calmly and names that mode, whose chip a phone keeps
 * behind a button; it asks for a choice only when the mode is missing
 * something.
 */
const droppedLine = (
  { dropped, remaining }: Readonly<{ dropped: number; remaining: number }>,
  problem: string | null,
  modeLabel: string,
): string =>
  remaining === 0
    ? `${ALL_DROPPED} ${problem ?? `The next answer uses ${modeLabel}.`}`
    : dropped === 1
      ? "One of this thread's models is no longer offered, so the prompt goes to the rest."
      : `${String(dropped)} of this thread's models are no longer offered, so the prompt goes to the rest.`;

export const promptHint = (input: HintInput): string => {
  if (input.skill !== null) {
    return `Sends with /${input.skill.name}, which ${readsLine(input.skill.reads)}.`;
  }
  if (input.incognito) return input.anyLocal ? INCOGNITO_HINT : INCOGNITO_NOWHERE;
  if (input.dropped !== null && input.dropped.dropped > 0)
    return droppedLine(input.dropped, input.problem, input.modeLabel);
  return input.problem ?? input.modeLine;
};
