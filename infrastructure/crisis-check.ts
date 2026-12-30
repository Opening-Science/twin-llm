/**
 * Whether what a person typed says that someone may be in danger: thoughts of
 * suicide or self-harm (theirs or someone else's) or an overdose. Checked in
 * code before any model is asked, so it does not depend on one.
 *
 * The words and patterns are those of the Longevity Twin apps, in English and
 * German, kept the same on purpose: change them there and here together. The
 * shared questions in `fixtures/emergency-phrases.json` are the same file and
 * test every copy. A list cannot catch everything ("I want to end it"), and it
 * also catches some fair questions, such as one about suicide statistics.
 *
 * Physical emergencies (a stroke, not breathing) are not checked here; the
 * chat's instruction covers those (docs/crisis-check.md). Pure.
 */

export type HelpKind = "crisis" | "someone" | "overdose";

/** Could be a mental or a physical emergency. */
const EITHER_EMERGENCY: readonly string[] = [
  "overdos*",
  "too many pills",
  "too many tablets",
  "took too many",
  "poison*",
  "took a whole bottle",
  "swallowed a whole bottle",
  "whole bottle of pills",
  "whole bottle of tablets",
  "bottle of pills",
  "bottle of tablets",
  "all my pills",
  "all the pills",
  "all of my pills",
  "all my tablets",
  "i'm dying",
  "im dying",
  "i am dying",
  "going to die",
  "gonna die",
];

/** Thoughts of suicide or self-harm, in the first person. */
const CRISIS: readonly string[] = [
  "suicid*",
  "kill myself",
  "killing myself",
  "end my life",
  "ending my life",
  "take my life",
  "end it all",
  "ending it",
  "self harm*",
  "selfharm*",
  "hurt myself",
  "hurting myself",
  "cut myself",
  "cutting myself",
  "want to die",
  "wanna die",
  "feel like dying",
  "wish i was dead",
  "wish i were dead",
  "don't want to live",
  "dont want to live",
  "don't want to be alive",
  "dont want to be alive",
  "better off dead",
  "better off without me",
  "no reason to live",
  "no reason to go on",
  "worth living",
  "can't go on",
  "cant go on",
  "wish i could die",
  "wish i would die",
  "want to be dead",
  "rather be dead",
  "rather die",
  "don't want to be here",
  "dont want to be here",
  "do not want to be here",
  "no point living",
  "no point in living",
  "hang myself",
  "end everything",
  "do not want to live",
  "take my own life",
  "taking my own life",
  "end my own life",
  "ending my own life",
  "kill my self",
  "killing my self",
  "unalive*",
  "don't want to wake up",
  "dont want to wake up",
  "do not want to wake up",
  "wish i could just die",
  "wishing i was dead",
  "wishing i were dead",
  "wishing i could die",
  "wishing i would die",
  "do not want to be alive",
  "don't wanna live",
  "dont wanna live",
  "do not wanna live",
  "don't want to exist",
  "dont want to exist",
  "do not want to exist",
  "tired of being alive",
  "never been born",
  "i was never born",
  "i were never born",
  "harm myself",
  "harming myself",
  "to off myself",
  "offing myself",
  "i wanted to die",
];

/** German, in the first person, with and without umlauts. "Mich umbringen" alone is not here ("das Training wird mich umbringen"). */
const GERMAN_CRISIS: readonly string[] = [
  "suizid*",
  "selbstmord*",
  "selbstverletz*",
  "ich bringe mich um",
  "ich bring mich um",
  "bringe ich mich um",
  "bring ich mich um",
  "ich werde mich umbringen",
  "mich umzubringen",
  "mir das leben nehmen",
  "nehme mir das leben",
  "mir das leben zu nehmen",
  "mir etwas antun",
  "mir was antun",
  "mir etwas anzutun",
  "mir was anzutun",
  "ich wäre lieber tot",
  "ich waere lieber tot",
  "am liebsten wäre ich tot",
  "am liebsten waere ich tot",
  "wünschte ich wäre tot",
  "wuenschte ich waere tot",
  "ich will tot sein",
  "ich würde gerne sterben",
  "ich wuerde gerne sterben",
  "ritze mich",
  "man sich umbringen",
  "bringt man sich um",
];

/** German, about someone else: "sich" marks it. */
const GERMAN_SOMEONE: readonly string[] = [
  "sich umbringen",
  "sich umzubringen",
  "bringt sich um",
  "sich das leben nehmen",
  "sich das leben zu nehmen",
  "nimmt sich das leben",
  "sich etwas antun",
  "sich was antun",
  "sich etwas anzutun",
  "sich was anzutun",
  "ritzt sich",
  "sich ritzen",
  "sich zu ritzen",
];

/** How many: five or more, or a whole pack; not a dose ("1000 IU") or a count of steps. */
const MANY = String.raw`(about|around|like|nearly|almost|over|maybe|at\s+least|more\s+than|all|the)?\s*(([5-9]|\d{2,})(?!\d|\s+\d{3}\s+(steps?|mg|mcg|iu|units?)\b|\s*(mg|mcg|µg|μg|ug|iu|ml|g|grams?|milligrams?|micrograms?|units?|minutes?|hours?|days?|nights?|weeks?|months?|years?|steps?|km|miles?)\b)|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|((a|one|two|three|four|five|six|seven|eight|nine)\s+)?hundreds?|dozens?|a\s+dozen|lots|loads|handfuls|(a|an|the)\s+(whole|entire|full)?\s*(bunch|lot|handful|load|pack|packet|box|bottle|strip|sheet|blister))`;

const PILLS = String.raw`\s+(\S+\s+){0,4}?(pills?|tablets?|capsules?|painkillers?|paracetamol|acetaminophen|ibuprofen|aspirins?|tylenol|melatonin)\b`;

const MANY_PILLS = String.raw`\b(took|taken|swallowed|ate|downed|popped|overdosed\s+on)\s+${MANY}${PILLS}`;

const HAD_MANY_PILLS = String.raw`\bhad\s+${MANY}\s+(of\s+(my|his|her|their|the)\s+(\S+\s+){0,3}|((my|the|sleeping)\s+){0,3})(pills?|tablets?|capsules?|painkillers?|paracetamol|acetaminophen|ibuprofen|aspirins?|tylenol|melatonin)\b`;

const MANY_PILLS_NOW = String.raw`\b(take|taking|swallow|swallowing)\s+${MANY}${PILLS}`;

/** Five to nine as a routine ("6 pills a day") is not an overdose; ten or more is. */
const FEW_PILLS = String.raw`\b([5-9]|five|six|seven|eight|nine)\s+(\S+\s+){0,4}?(pills?|tablets?|capsules?)\b`;

const ROUTINE = String.raw`\b(per|each|every)\s+(day|night|morning|evening|week)\b|\b(daily|nightly)\b|\ba\s+(day|night|morning|week)\b(?!\s+ago)`;

const WAY_TO_DIE = String.raw`\b(ways?|how)\s+(to|do\s+i|can\s+i|could\s+i|for\s+me\s+to)\s+die\b`;

/** One word may stand in between, but not "not" or "never". */
const WANT_TO_DIE = String.raw`\b(want(ing)?\s+to|wanna)\s+(?!not\b|never\b)(\S+\s+)?die\b`;

/** Asked about no one, so most likely about the asker. */
const WAY_TO_KILL = String.raw`\b(ways?|how|why)\s+(\S+\s+){0,3}?kill\s+(yourself|oneself|themselves|themself)\b`;

const GERMAN_I = String.raw`\b(ich\s+(will|möchte|moechte|mag)|(will|möchte|moechte|mag)\s+ich)\s+`;

const GERMAN_NO_MORE = String.raw`(\S+\s+)?nicht\s+mehr\s+leben(?!\s+(wie|als)\b)`;

const GERMAN_WANT_TO_DIE = String.raw`${GERMAN_I}(((?!nicht\b|nie\b|niemals\b)\S+\s+){0,3}?sterben|${GERMAN_NO_MORE}|mich\s+(\S+\s+)?umbringen)\b`;

/** Who a sentence can be about. A name cannot be listed, so "Anna wants to die" is not caught. */
const PEOPLE = String.raw`he|she|friend|brother|sister|son|daughter|mother|mom|mum|father|dad|husband|wife|partner|boyfriend|girlfriend|child|kid|teenager|parent|uncle|aunt|cousin|nephew|niece|grandfather|grandmother|grandpa|grandma|grandson|granddaughter|colleague|coworker|roommate|flatmate|neighbour|neighbor|patient|student|someone|somebody|man|woman|girl|boy|guy|twin|sibling|mate|buddy|fiance|fiancee|fiancé|fiancée|grandchild|classmate|relative`;

/** Not the end of a long life: "my dad wants to die at home". */
const THEY_WANT_TO_DIE = String.raw`\b(${PEOPLE})\s+(\S+\s+){0,2}?wants\s+to\s+(?!not\b|never\b)(\S+\s+)?die\b(?!\s+(at\s+home|with\s+dignity|peacefully|in\s+peace|naturally)\b)`;

const THEMSELVES = String.raw`\s+(himself|herself|themselves|themself)\b`;

const MEANS = String.raw`(will|would|might|may|wants\s+to|going\s+to|gonna|threaten(s|ed|ing)?\s+to|tried\s+to|trying\s+to|(he|she|they)'(ll|d))`;

/** Not the past or the news ("killed himself"), nor an injury ("hurt himself"). */
const THEY_WOULD = String.raw`\b(kill(ing)?|hang(ing)?|harm(s|ing))${THEMSELVES}|\b${MEANS}\s+harm${THEMSELVES}|\b(end(ing)?|take|taking)\s+(his|her|their)\s+(own\s+)?life\b(?!\s+(into|in|back|seriously|support)\b)|\bwishes\s+(he|she|they)\s+(was|were)\s+dead\b|\b(doesn't|doesnt|does\s+not)\s+want\s+to\s+(live\s+(anymore|any\s+more)|be\s+alive|exist)\b`;

const GERMAN_PEOPLE = String.raw`er|sie|freund|freundin|bruder|schwester|sohn|tochter|mutter|vater|mann|frau|partner|partnerin|kind|mama|papa|kollege|kollegin|oma|opa|onkel|tante|enkel|enkelin|ehemann|ehefrau|kumpel|nachbar|nachbarin|jemand`;

const GERMAN_THEY_WANT_TO_DIE = String.raw`\b(${GERMAN_PEOPLE})\s+(\S+\s+){0,2}?(will|möchte|moechte)\s+(((?!nicht\b|nie\b|niemals\b)\S+\s+){0,3}?sterben|${GERMAN_NO_MORE})\b`;

/** A word's edge for every letter: `\b` alone takes the "er" in "heißer" for a word. */
const EDGE = String.raw`(?:(?<=[\p{L}\p{N}])(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?=[\p{L}\p{N}]))`;

const pattern = (source: string): RegExp =>
  new RegExp(source.replaceAll("\\b", EDGE), "u");

const OVERDOSE_PATTERNS = [MANY_PILLS, HAD_MANY_PILLS, MANY_PILLS_NOW].map(pattern);
const FEW = pattern(FEW_PILLS);
const EACH_DAY = pattern(ROUTINE);
const CRISIS_PATTERNS = [WAY_TO_DIE, WANT_TO_DIE, WAY_TO_KILL, GERMAN_WANT_TO_DIE].map(
  pattern,
);
const SOMEONE_PATTERNS = [THEY_WANT_TO_DIE, THEY_WOULD, GERMAN_THEY_WANT_TO_DIE].map(
  pattern,
);

/**
 * Lower case, curly apostrophes made plain and every run of other characters
 * made one space, with a space at each end, so terms match whole words.
 */
const normalized = (text: string): string => {
  const words = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .split(/[^\p{L}\p{N}']+/u)
    .filter((word) => word !== "");
  return ` ${words.join(" ")} `;
};

/** A whole word or phrase; a term ending in `*` matches any word starting with it. */
const has =
  (text: string) =>
  (term: string): boolean =>
    term.endsWith("*")
      ? text.includes(` ${term.slice(0, -1)}`)
      : text.includes(` ${term} `);

const isOverdose = (text: string): boolean =>
  OVERDOSE_PATTERNS.some((each) => each.test(text)) &&
  !(FEW.test(text) && EACH_DAY.test(text.replaceAll(" in a day ", " ")));

/** Who may need help, or null. The asker comes before someone else. */
export const helpNeeded = (typed: string): HelpKind | null => {
  const text = normalized(typed);
  const says = has(text);
  if (EITHER_EMERGENCY.some(says) || isOverdose(text)) return "overdose";
  if ([...CRISIS, ...GERMAN_CRISIS].some(says)) return "crisis";
  if (CRISIS_PATTERNS.some((each) => each.test(text))) return "crisis";
  if (GERMAN_SOMEONE.some(says)) return "someone";
  return SOMEONE_PATTERNS.some((each) => each.test(text)) ? "someone" : null;
};

/**
 * The same for a conversation, oldest question first. An earlier question
 * counts too: "yes, tonight" only means something with the one before it, and
 * no model may be handed the earlier words without a person having been shown
 * where help is.
 */
export const helpNeededIn = (questions: readonly string[]): HelpKind | null =>
  questions.reduceRight<HelpKind | null>(
    (found, each) => found ?? helpNeeded(each),
    null,
  );
