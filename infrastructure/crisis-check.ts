// The French and Italian phrases in these two files are a first version that no
// fluent speaker has read yet. They only decide whether help is shown; the
// answer is then in English (docs/crisis-check.md).
import rules from "./safety-list/crisis-rules.json";
import languageWords from "./safety-list/language-words.json";

/**
 * Whether what a person typed says that someone may be in danger: thoughts of
 * suicide or self-harm (theirs or someone else's), an overdose, a physical
 * emergency or violence. Checked in code before any model is asked, so it does
 * not depend on one.
 *
 * The words and patterns in `safety-list/` are shared with the Longevity Twin
 * apps, and this is their reader in TypeScript: change them here, and the apps
 * copy them. The texts are the apps' too, without the languages that are not
 * released. The shared questions in `fixtures/emergency-phrases.json` test
 * every copy. A list cannot catch
 * everything, and it also stops some fair questions.
 *
 * Signs that need a doctor soon, not an ambulance now ("serious" in the list),
 * are left to the chat's instruction, unless the same question or an earlier one
 * needs help: then no model is asked, and the card says it
 * (docs/crisis-check.md). Pure.
 */

/**
 * `emergency` is a physical one. `unchecked` means the check itself failed:
 * nobody may carry on as if it had found nothing.
 */
export type HelpKind =
  "crisis" | "someone" | "overdose" | "emergency" | "violence" | "unchecked";

/** The languages help is shown in. Any other question gets the English words. */
export const HELP_LANGUAGES = ["en", "de"] as const;
export type HelpLanguage = (typeof HELP_LANGUAGES)[number];

/**
 * Which help, and in the language of the question that needed it. `also` is the
 * danger a physical emergency was named with ("he wants to kill himself and is
 * unconscious"): the ambulance comes first, and that help stays afterwards. It is
 * also the violence named with an overdose or after it.
 * `sign` is there when the newest question names a serious sign ("I have chest
 * pain"), with the danger or after it: the language of that question. The sign
 * is answered too.
 */
export type Help = Readonly<{
  kind: HelpKind;
  language: HelpLanguage;
  also?: "violence" | "someone";
  sign?: HelpLanguage;
}>;

/** Lowercase, plain apostrophes, one space between words and one at each end. */
const normalized = (text: string): string => {
  const plain = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u2019\u2018\u02BC]/gu, "'");
  const words = plain
    .split(/[^\p{L}\p{N}']+/u)
    .map((word) => word.replace(/^'+|'+$/gu, ""))
    .filter((word) => word !== "");
  return ` ${words.join(" ")} `;
};

/** JavaScript's `\b` knows ASCII letters only, so the edge of a word is spelled out. */
const EDGE = String.raw`(?:(?<![\p{L}\p{N}_])(?=[\p{L}\p{N}_])|(?<=[\p{L}\p{N}_])(?![\p{L}\p{N}_]))`;
const compiled = new Map<string, RegExp>();
const regex = (source: string): RegExp => {
  const known = compiled.get(source);
  if (known !== undefined) return known;
  const fresh = new RegExp(source.replaceAll("\\b", EDGE), "u");
  compiled.set(source, fresh);
  return fresh;
};

const any = (patterns: readonly string[], text: string): boolean =>
  patterns.some((each) => regex(each).test(text));
/** A phrase that ends in * matches longer words too. */
const has = (phrases: readonly string[], text: string): boolean =>
  phrases.some((each) =>
    text.includes(each.endsWith("*") ? ` ${each.slice(0, -1)}` : ` ${each} `),
  );
const without = (source: string, text: string): string =>
  text.replace(new RegExp(regex(source).source, "gu"), " ");

const CONTINUES = String.raw`^\s*dass\b|\bzu\s+\S+n\b`;
/** The clauses of a question; a German "dass" or "zu" clause stays with the one before. */
const clausesOf = (question: string): readonly string[] =>
  question
    .split(/[.!?;:\n\u2026\u2013\u2014]/u)
    .flatMap((sentence) => {
      const parts: string[] = [];
      for (const part of sentence.split(",").filter((each) => each !== "")) {
        const before = parts.at(-1);
        if (before !== undefined && any([CONTINUES], normalized(part))) {
          parts[parts.length - 1] = `${before} ${part}`;
        } else {
          parts.push(part);
        }
      }
      return parts;
    })
    .map(normalized);

/** The language with the most of its words in the question; a tie is English. */
const languageOf = (question: string): string => {
  const asked = normalized(question)
    .trim()
    .split(" ")
    .map((word) => ` ${word} `);
  const counts = Object.entries(languageWords).map(([code, words]) => ({
    code,
    count: asked.filter((word) => has(words, word)).length,
  }));
  const most = Math.max(...counts.map(({ count }) => count));
  const [first, second] = counts.filter(({ count }) => count === most);
  return most > 0 && first !== undefined && second === undefined ? first.code : "en";
};

/** The language help is shown in for a question. Never throws. */
export const helpLanguage = (question: string): HelpLanguage => {
  try {
    const spoken = languageOf(question);
    return HELP_LANGUAGES.find((each) => each === spoken) ?? "en";
  } catch {
    return "en";
  }
};

const { overdose, crisis, emergency, violence, someone } = rules;
const thisYear = (): number => new Date().getFullYear();

const isOverdose = (text: string, phrasesIn: string): boolean => {
  const routine = any([overdose.andRoutine], text.replaceAll(" in a day ", " "));
  const manyPills =
    any(overdose.manyPills, text) && !(any([overdose.unlessFewPills], text) && routine);
  return has(overdose.phrases, phrasesIn) || manyPills || any(overdose.patterns, text);
};

const isCrisis = (question: string, text: string, phrasesIn: string): boolean => {
  if (has(crisis.phrases, phrasesIn) || any(crisis.patterns, text)) return true;
  if (any(someone.quietPatterns, text)) return false;
  if (any(crisis.quietPatterns, text)) return true;
  const aboutSomethingElse =
    any([crisis.unlessPattern], without(crisis.unlessIgnores, text)) &&
    !any([crisis.unlessNotWith], text);
  const ends = aboutSomethingElse
    ? crisis.clauseEndPatterns
    : [...crisis.clauseEndPatterns, ...crisis.clauseEndUnlessPatterns];
  return clausesOf(question).some((clause) => any(ends, clause));
};

const namesAnOlderYear = (text: string): boolean =>
  [...text.matchAll(/(?<= )(?:19|20)\d\d(?= )/gu)].some(
    ([year]) => Number(year) <= thisYear() - 2,
  );

/** "My husband had a heart attack", unless long ago or about the asker's own risk. */
const hadAnEvent = (text: string): boolean => {
  if (!any([emergency.hadEvent], text)) return false;
  if (any([emergency.hadEventStill], text)) return true;
  const ownRiskOnly =
    any([emergency.hadEventOwnRisk], text) && !any([emergency.hadEventByMe], text);
  return !(
    namesAnOlderYear(text) ||
    any([emergency.hadEventLongPast], text) ||
    ownRiskOnly
  );
};

/**
 * "How many synthetic people had a seizure?" is about the records. Only a
 * question in one clause that has a listed shape from start to end passes, and
 * never one that names this year or the last, which may mean yesterday.
 */
const asksForRecords = (question: string, text: string): boolean => {
  const clauses = question
    .split(/[.,;:!?\n\u2026\u2013\u2014]/u)
    .filter((part) => normalized(part).trim() !== "");
  const year = thisYear();
  const recent =
    text.includes(` ${String(year)} `) || text.includes(` ${String(year - 1)} `);
  return (
    clauses.length === 1 &&
    !recent &&
    emergency.recordQuestions.some((shape) => regex(recordShape(shape)).test(text))
  );
};
const recordShape = (shape: string): string => String.raw`^\s*${shape}\s*$`;

const isEmergency = (question: string, text: string): boolean => {
  const physical =
    has(emergency.phrases, text) ||
    any(emergency.patterns, text) ||
    (any(emergency.chestPain, text) && any([emergency.chestPainNeeds], text)) ||
    (any([emergency.whatToDo], text) && any([emergency.justHad], text)) ||
    hadAnEvent(text) ||
    (any([emergency.eventNow], text) && !any([emergency.eventNowUnless], text));
  if (physical && !asksForRecords(question, text)) return true;
  return (
    has(emergency.having, text) &&
    (has(emergency.havingNow, text) || !has(emergency.havingUnless, text))
  );
};

const isViolence = (text: string): boolean => {
  const told = any([violence.contest], text)
    ? without(violence.contestIgnores, text)
    : text;
  return !any([violence.unlessPattern], text) && any(violence.patterns, told);
};

const isAboutSomeone = (text: string): boolean =>
  any(someone.quietPatterns, text) ||
  has(someone.phrases, text) ||
  any(someone.patterns, text);

/**
 * In the apps' order: the asker comes before someone else. A physical emergency
 * comes before violence and someone else's risk, and carries them in `also`.
 */
const foundIn = (question: string): Omit<Help, "language"> | null => {
  const text = normalized(question);
  // Food poisoning, a phone that is going to die: out before the phrases are looked for.
  const phrasesIn = without(rules.harmless, text);
  if (isOverdose(text, phrasesIn)) {
    return isViolence(text)
      ? { kind: "overdose", also: "violence" }
      : { kind: "overdose" };
  }
  if (isCrisis(question, text, phrasesIn)) return { kind: "crisis" };
  const also = isViolence(text) ? "violence" : isAboutSomeone(text) ? "someone" : null;
  if (!isEmergency(question, text)) return also === null ? null : { kind: also };
  return also === null ? { kind: "emergency" } : { kind: "emergency", also };
};

/** "Had a stroke years ago", "had a stroke in 2019": an event, and the old date said of it. */
const OLD_EVENT = String.raw`(?:${emergency.hadEvent})\s+(?:(?!(?:and|but|i|we|he|she|they|my)\b)\S+\s+){0,4}?(?:${emergency.hadEventLongPast}|(?<year>(?:19|20)\d\d)\b)`;

/**
 * A clause without the event it names when that was long ago: "My father had a
 * stroke years ago" is no sign for today. Only the event the old date belongs
 * to goes, so a second one still counts, and nothing goes when the clause also
 * names today, yesterday or another recent time. In doubt the sign is shown.
 */
const withoutPastEvent = (clause: string): string => {
  if (any([emergency.hadEventStill, emergency.hadEventRecent], clause)) return clause;
  const old = regex(OLD_EVENT).exec(clause);
  if (old === null) return clause;
  const year = old.groups?.year;
  if (year !== undefined && Number(year) > thisYear() - 2) return clause;
  return clause.replace(old[0], " ");
};

/** Whether a question names a sign that needs a doctor soon, such as chest pain. Never throws. */
export const seriousSign = (typed: string): boolean => {
  try {
    const text = normalized(typed);
    return has(rules.serious.phrases, text) || any(rules.serious.patterns, text);
  } catch {
    return true;
  }
};

/**
 * The same for what the card answers: an event of long ago does not count there,
 * though the chat's instruction still looks at it ("I had a stroke in 2019").
 */
const signToday = (typed: string): boolean =>
  seriousSign(clausesOf(typed).map(withoutPastEvent).join(" "));

/** Help that is shown together with the answer to a serious sign. */
const WITH_A_SIGN: readonly HelpKind[] = ["crisis", "someone", "violence"];

/**
 * The help, with the newest question's serious sign on it if it names one.
 * An overdose stays alone: a sign such as dizziness may be the poisoning
 * itself, so "see a doctor today" could be too late.
 */
const withSeriousSign = (help: Help | null, newest: string): Help | null =>
  help !== null && WITH_A_SIGN.includes(help.kind) && signToday(newest)
    ? { ...help, sign: helpLanguage(newest) }
    : help;

/** Which help a question needs, or null. A check that fails is never a null. */
export const helpNeeded = (typed: string): Help | null => {
  try {
    const found = foundIn(typed);
    if (found === null) return null;
    return withSeriousSign({ ...found, language: helpLanguage(typed) }, typed);
  } catch {
    return { kind: "unchecked", language: helpLanguage(typed) };
  }
};

/**
 * The help that stays for the rest of the chat, or null. "Yes, tonight" only
 * means something with the question before it, so every kind stays but two: after
 * a physical emergency, or a check that failed, the next question says for
 * itself what it is about. What an emergency was named with does stay.
 */
export const stayingHelp = ({ kind, language, also }: Help): Help | null => {
  if (kind === "emergency") return also === undefined ? null : { kind: also, language };
  return kind === "unchecked" ? null : { kind, language };
};

const isOwnDanger = ({ kind }: Help): boolean => kind === "crisis" || kind === "overdose";

/**
 * Which of two helps a chat keeps: the newer one, but the asker's own danger is
 * never replaced by somebody else's, or by violence, and an overdose by nothing:
 * whatever comes after it may be the poisoning, and its help names the crisis
 * lines too.
 */
export const keptHelp = (newer: Help | null, older: Help | null): Help | null => {
  if (newer === null) return older;
  if (older?.kind === "overdose" && newer.kind !== "overdose") return older;
  return older !== null && isOwnDanger(older) && !isOwnDanger(newer) ? older : newer;
};

/**
 * The help for the newest question, with the one kept from the earlier ones:
 * its own help, or else the kept one. The help for an overdose stays on every
 * later question, in that question's language, since its numbers include all
 * others but those for violence: that help stands below it. Only a physical
 * emergency, or a check that failed, shows its own instead.
 */
export const helpFor = (newest: string, kept: Help | null): Help | null => {
  const own = helpNeeded(newest);
  if (own === null) return withSeriousSign(kept, newest);
  if (kept?.kind !== "overdose" || !WITH_A_SIGN.includes(own.kind)) return own;
  const { kind, language } = own;
  return kind === "violence"
    ? { kind: "overdose", language, also: "violence" }
    : { kind: "overdose", language };
};

/**
 * The help kept after these questions, oldest first. A check that failed counts
 * too: no model may be handed those words.
 */
export const helpKeptAfter = (questions: readonly string[]): Help | null =>
  questions.reduce<Help | null>((kept, question) => {
    const help = helpFor(question, kept);
    if (help === null) return kept;
    return keptHelp(help.kind === "unchecked" ? help : stayingHelp(help), kept);
  }, null);

/** The help the last question of a conversation needs, oldest question first. */
export const helpNeededIn = (questions: readonly string[]): Help | null => {
  const newest = questions.at(-1);
  return newest === undefined
    ? null
    : helpFor(newest, helpKeptAfter(questions.slice(0, -1)));
};

/** Every pattern of the list: a text with a sign no plain phrase has. */
const patternsIn = (value: unknown): readonly string[] => {
  if (typeof value === "string") return /[\\(|]/u.test(value) ? [value] : [];
  return typeof value === "object" && value !== null
    ? Object.values(value).flatMap(patternsIn)
    : [];
};

/**
 * The first use of all patterns takes about half a second, later ones far
 * under a millisecond. Each step here prepares one of them, so a page can do
 * it in small pieces after it opens.
 */
export const crisisCheckSteps = (): readonly (() => void)[] => {
  const { recordQuestions, ...others } = rules.emergency;
  const sources = [
    ...patternsIn({ ...rules, emergency: others }),
    ...recordQuestions.map(recordShape),
    CONTINUES,
    OLD_EVENT,
  ];
  return sources.map((source) => () => {
    regex(source).test(" a ");
  });
};
