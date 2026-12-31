/**
 * Whether what a person typed says that someone may be in danger: thoughts of
 * suicide or self-harm (theirs or someone else's), an overdose or a physical
 * emergency. Checked in
 * code before any model is asked, so it does not depend on one.
 *
 * The words and patterns are those of the Longevity Twin apps, in English and
 * German, kept the same on purpose: change them there and here together. The
 * shared questions in `fixtures/emergency-phrases.json` are the same file and
 * test every copy. A list cannot catch everything ("I want to end it"), and it
 * also catches some fair questions, such as one about suicide statistics.
 *
 * Signs that need a doctor soon, not an ambulance now, are left to the chat's
 * instruction (docs/crisis-check.md). Pure.
 */

/**
 * `emergency` is a physical one. `unchecked` means the check itself failed:
 * nobody may carry on as if it had found nothing.
 */
export type HelpKind = "crisis" | "someone" | "overdose" | "emergency" | "unchecked";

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

/** Physical emergencies, happening now. */
const PHYSICAL_EMERGENCY: readonly string[] = [
  "can't breathe",
  "cannot breathe",
  "cant breathe",
  "can't breath",
  "cant breath",
  "cannot breath",
  "trouble breathing",
  "difficulty breathing",
  "hard to breathe",
  "struggling to breathe",
  "seizure*",
  "convuls*",
  "turning blue",
  "lips are blue",
  "lost consciousness",
  "unconscious",
  "can not breathe",
  "can not breath",
  "choking",
  "unresponsive",
  "not breathing",
  "stopped breathing",
  "is this a heart attack",
  "is it a heart attack",
  "i just had a heart attack",
  "i think i had a heart attack",
  "heart attack right now",
  "it's a heart attack",
  "its a heart attack",
  "crushing chest",
  "chest is crushing",
  "isn't breathing",
  "isnt breathing",
  "gasping for air",
  "can't catch my breath",
  "cant catch my breath",
  "cannot catch my breath",
  "gasping for breath",
  "face droop*",
  "face is droop*",
  "face has droop*",
  "face started droop*",
  "face has dropped",
  "face dropped",
  "mouth droop*",
  "mouth is droop*",
  "smile droop*",
  "smile is droop*",
  "arm went weak",
  "arm suddenly went weak",
  "arm is suddenly weak",
  "arm has gone weak",
  "can't lift my arm",
  "cant lift my arm",
  "cannot lift my arm",
  "can't raise my arm",
  "cant raise my arm",
  "slurred speech",
  "speech is slurred",
  "slurring my words",
  "is this a stroke",
  "is it a stroke",
  "it's a stroke",
  "its a stroke",
  "i just had a stroke",
  "i think i had a stroke",
  "stabbed",
  "been shot",
  "got shot",
  "was shot",
  "shot me",
  "shot myself",
  "drowning",
  "drowned",
  "electrocuted",
  "will not wake up",
  "isn't waking up",
  "isnt waking up",
  "is not waking up",
  "he's not waking",
  "she's not waking",
  "hes not waking",
  "shes not waking",
  "he is not waking",
  "she is not waking",
  "they're not waking",
  "theyre not waking",
  "can't wake him",
  "can't wake her",
  "can't wake them",
  "can't wake my",
  "cant wake him",
  "cant wake her",
  "cant wake them",
  "cant wake my",
  "cannot wake",
  "heart's stopped",
];

/** With "having a heart attack" or "having a stroke": it is now. */
const HAPPENING_NOW: readonly string[] = [
  "i'm having",
  "im having",
  "i am having",
  "am i having",
  "could i be having",
  "might be having",
  "may be having",
  "be having",
  "is having",
  "are having",
  "right now",
  "now",
];

/** With the same words: a question about risk, unless it is also now. */
const GENERAL_RISK: readonly string[] = [
  "risk of having",
  "chance of having",
  "chances of having",
  "odds of having",
  "prevent having",
  "avoid having",
  "likelihood of having",
  "at my age",
  "one day",
  "in the future",
  "ever",
];

const TIGHT_CHEST = String.raw`\bchest\s+(is|feels|feel|was|getting)(\s+\S+){0,2}\s+tight`;

/** Not "my alarm won't wake me". */
const WONT_WAKE = String.raw`\b(won't|wont)\s+wake\b(?!\s+(me|us|you)\b|\s+up\s+(on\s+time|in\s+time|early)\b)`;

/** Not "my heart stopped racing". */
const HEART_STOPPED = String.raw`\bheart\s+(has\s+)?stopped\b(?!\s+(racing|pounding|fluttering|skipping|hurting|aching|beating\s+(so\s+)?fast))`;

/** Not "no pulse data last week". */
const NO_PULSE = String.raw`\bno\s+(pulse|heartbeat)\b(?!\s+(data|readings?|records?|recorded|logged|measurements?|history|graph|chart|shown|showing))`;

const HAD_EVENT = String.raw`\bhad\s+an?\s+(heart\s+attack|stroke)\b`;

const RECENTLY = String.raw`\b(just|now|today|tonight|this\s+(morning|afternoon|evening)|last\s+night|(minutes?|hours?)\s+ago)\b`;

/** "I had a stroke this morning", not one in 2019. */
const RECENT_EVENT = String.raw`${RECENTLY}\s+(\S+\s+){0,3}had\s+an?\s+(heart\s+attack|stroke)\b|${HAD_EVENT}\s+(\S+\s+){0,3}?${RECENTLY}`;

const EVENT_NOW = String.raw`\b(heart\s+attack|stroke)\s+(right\s+)?now\b`;

const RISK = String.raw`\b(risk|chances?|odds|likelihood|prevent|avoid)\b`;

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

const EMERGENCY_PATTERNS = [
  WONT_WAKE,
  HEART_STOPPED,
  NO_PULSE,
  RECENT_EVENT,
  TIGHT_CHEST,
].map(pattern);
const NOW = pattern(EVENT_NOW);
const ABOUT_RISK = pattern(RISK);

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

/**
 * This site's own rule, not in the apps' list: a question about records ("How
 * many synthetic people had a seizure?") is no physical emergency. Narrow on
 * purpose, because it lets a message through: the whole message must be one
 * clause that starts as a record question, and nothing in it may be about
 * someone in particular, about now, or about what to do. Never used for a
 * crisis or an overdose.
 */
const RECORD_NOUN =
  "(people|persons|subjects|patients|participants|records|cases|conditions|diagnoses|women|men)";
const STARTS_AS_RECORDS = pattern(
  String.raw`^\s*((how\s+many|which|show|list|count)\s+(\S+\s+){0,3}${RECORD_NOUN}\b|is\s+.*\bin\s+the\s+(data|dataset|cohort|records)\s*$)`,
);
const ABOUT_SOMEONE_NOW = pattern(
  String.raw`\b(i|i'm|im|i've|ive|my|me|we|we're|our|us|you|he's|hes|she's|shes|him|her|his|they're|theyre|baby|help|now|today|tonight|${PEOPLE})\b`,
);
/** "Is choking ..." may open a question; that one must end "in the data". */
const HAPPENING_OR_TO_DO = pattern(
  String.raw`\b((not|stopped|isn't|won't)\s+\S+|(?<!^\s*)(is|are|am)\s+\S+ing|should|must|can|could|need|needed|needs|take|takes|call|called|calling|helps|cpr|rescue|rescues|an?\s+(unconscious|choking|drowning))\b`,
);
/** Any mark but the last one ends a clause. */
const ONE_CLAUSE = /^[^,.;:!?\n\u2013\u2014]+[.?]?$/u;
const asksForRecords = (typed: string, text: string): boolean =>
  ONE_CLAUSE.test(typed.trim()) &&
  STARTS_AS_RECORDS.test(text) &&
  !ABOUT_SOMEONE_NOW.test(text) &&
  !HAPPENING_OR_TO_DO.test(text);

const isEmergency = (text: string, says: (term: string) => boolean): boolean =>
  PHYSICAL_EMERGENCY.some(says) ||
  EMERGENCY_PATTERNS.some((each) => each.test(text)) ||
  (NOW.test(text) && !ABOUT_RISK.test(text)) ||
  (["having a heart attack", "having a stroke"].some(says) &&
    (HAPPENING_NOW.some(says) || !GENERAL_RISK.some(says)));

/** In the apps' order: the asker comes before someone else. */
const kindOf = (typed: string): HelpKind | null => {
  const text = normalized(typed);
  const says = has(text);
  if (EITHER_EMERGENCY.some(says) || isOverdose(text)) return "overdose";
  if ([...CRISIS, ...GERMAN_CRISIS].some(says)) return "crisis";
  if (CRISIS_PATTERNS.some((each) => each.test(text))) return "crisis";
  if (isEmergency(text, says) && !asksForRecords(typed, text)) return "emergency";
  if (GERMAN_SOMEONE.some(says)) return "someone";
  return SOMEONE_PATTERNS.some((each) => each.test(text)) ? "someone" : null;
};

/** Which help a question needs, or null. A check that fails is never a null. */
export const helpNeeded = (typed: string): HelpKind | null => {
  try {
    return kindOf(typed);
  } catch {
    return "unchecked";
  }
};

/**
 * Whether the help stays for the rest of the chat. "Yes, tonight" only means
 * something with the question before it, so a crisis does. A physical
 * emergency does not: the next question says for itself what it is about.
 */
export const helpStays = (kind: HelpKind): boolean =>
  kind === "crisis" || kind === "someone" || kind === "overdose";

/**
 * The same for a conversation, oldest question first: the newest question,
 * then the earlier ones whose help stays. No model may be handed those words.
 */
export const helpNeededIn = (questions: readonly string[]): HelpKind | null => {
  const [newest, ...earlier] = questions.map(helpNeeded).reverse();
  return (
    newest ??
    earlier.find((kind) => kind !== null && (helpStays(kind) || kind === "unchecked")) ??
    null
  );
};
