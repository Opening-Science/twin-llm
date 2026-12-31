import {
  disabledFromStored,
  type KnowledgeSourceId,
  normaliseDisabledSources,
  setSourceEnabled,
} from "./knowledge-sources";
import {
  type LiveSourceId,
  normaliseLiveSources,
  setLiveSourceEnabled,
} from "./live-sources";

/**
 * Every feature a person can switch on or off, in one list. Get started,
 * Settings, the menus, search and the server's checks are meant to read this
 * list and nothing else, so a feature is named, grouped and explained once.
 *
 * A switch is either held by a store that already existed (a knowledge
 * source, a live lookup, twin notes loading), and then it only names that
 * store, or it is held by the new list of choices on the person's profile
 * (`featureChoices`). That list holds only what a person changed, so a switch
 * nobody touched follows `initial`.
 *
 * Nothing here reads a database or a server setting: it is pure, so the
 * browser and the server share it. `feature-switch-store.ts` does the reads.
 */

export const FEATURE_GROUPS = [
  { id: "health-data", label: "Your health data" },
  { id: "chat", label: "What chat may use" },
  { id: "online", label: "Goes online" },
  { id: "twin", label: "Your Twin" },
  { id: "background", label: "In the background" },
  { id: "pages", label: "Pages" },
] as const;

export type FeatureGroupId = (typeof FEATURE_GROUPS)[number]["id"];

export const FEATURE_IDS = [
  "oura",
  "whoop",
  "google-health",
  "apple-health",
  "body-scans",
  "ct-scans",
  "imported-files",
  "genome",
  "wearable-readings",
  "twin-notes",
  "guidelines",
  "research-notes",
  "disease-figures",
  "synthetic-cohort",
  "specialists",
  "skills",
  "suggested-questions",
  "voice",
  "pubmed",
  "ensembl",
  "usage-statistics",
  "body-3d",
  "anatomy",
  "live-vitals",
  "your-day",
  "twin-recap",
  "street-map",
  "kiosk",
  "scheduled-tasks",
  "activity-tray",
  "dashboard",
  "search",
  "lab",
] as const;

export type FeatureId = (typeof FEATURE_IDS)[number];

/** Where a switch's choice is kept. */
export type FeatureHolder =
  /** The list of choices on the person's profile. */
  | Readonly<{ by: "choices" }>
  /** Knowledge sources chat already switches: on when every one of them is on. */
  | Readonly<{ by: "knowledge-sources"; ids: readonly KnowledgeSourceId[] }>
  /** A live public lookup, off until chosen. */
  | Readonly<{ by: "live-source"; id: LiveSourceId }>
  /** Loading twin notes into new chats. */
  | Readonly<{ by: "twin-notes" }>;

/** What the server itself must allow before a switch can be on. */
export type FeatureNeed =
  /** Sends something to another machine, so never in local-only mode. */
  | "online"
  /** Served by the website only, not by the Mac app's server. */
  | "website";

export type FeatureSwitch = Readonly<{
  id: FeatureId;
  group: FeatureGroupId;
  label: string;
  /** One plain line; it says so when something leaves this machine. */
  line: string;
  /** What a person who never chose gets. Unused for a switch held elsewhere. */
  initial: boolean;
  /**
   * Personal data, or something that goes online: off whenever the person's
   * choices cannot be read, so a failed read never opens it by mistake.
   */
  guarded: boolean;
  holder: FeatureHolder;
  need?: FeatureNeed;
}>;

const CHOICES: FeatureHolder = { by: "choices" };

const sources = (...ids: readonly KnowledgeSourceId[]): FeatureHolder => ({
  by: "knowledge-sources",
  ids,
});

export const FEATURE_SWITCHES: readonly FeatureSwitch[] = [
  {
    id: "oura",
    group: "health-data",
    label: "Oura",
    line: "Link an Oura ring and read its sleep, heart and activity data. Oura's servers are asked when you link and when you sync.",
    initial: true,
    guarded: true,
    holder: CHOICES,
  },
  {
    id: "whoop",
    group: "health-data",
    label: "WHOOP",
    line: "Link a WHOOP strap and read its sleep, recovery and training data. WHOOP's servers are asked when you link and when you sync.",
    initial: true,
    guarded: true,
    holder: CHOICES,
  },
  {
    id: "google-health",
    group: "health-data",
    label: "Google Health",
    line: "Link Google Health and read its data. Google's servers are asked when you link and when you sync.",
    initial: true,
    guarded: true,
    holder: CHOICES,
  },
  {
    id: "apple-health",
    group: "health-data",
    label: "Apple Health",
    line: "Take the readings the Mac app or the iPhone sends. They stay on this machine.",
    initial: true,
    guarded: true,
    holder: CHOICES,
  },
  {
    id: "body-scans",
    group: "health-data",
    label: "Body scans (BodyLoop)",
    line: "Connect a BodyLoop scanner, show its body scans and fetch new ones when Your Twin opens. Only the scanner you name is asked.",
    initial: true,
    guarded: true,
    holder: CHOICES,
  },
  {
    id: "ct-scans",
    group: "health-data",
    label: "CT scans",
    line: "Show the example CT scans stored on this machine, slice by slice. They are other people's scans, from open data.",
    initial: true,
    guarded: true,
    holder: CHOICES,
  },
  {
    id: "imported-files",
    group: "health-data",
    label: "Imported files",
    line: "Let chat read the files you imported, such as lab results and health records. They stay on this machine.",
    initial: false,
    guarded: true,
    holder: sources("imported-data"),
  },
  {
    id: "genome",
    group: "health-data",
    label: "Genome",
    line: "Let chat ask the genome service on this machine and read imported variant files. Nothing leaves this machine.",
    initial: false,
    guarded: true,
    holder: sources("ark-genome", "vcf-variants"),
  },
  {
    id: "wearable-readings",
    group: "chat",
    label: "Your wearable readings",
    line: "Let chat use the latest readings of your linked wearables and work out sleep, heart and training figures from them on this server.",
    initial: true,
    guarded: true,
    holder: sources("wearable-analytics"),
  },
  {
    id: "twin-notes",
    group: "chat",
    label: "Twin notes",
    line: "Load the notes you saved with /compact into new chats and skill runs, newest first. Incognito chats never load them.",
    initial: true,
    guarded: true,
    holder: { by: "twin-notes" },
  },
  {
    id: "guidelines",
    group: "chat",
    label: "Medical guidelines",
    line: "Search the guideline texts stored on this machine and cite them.",
    initial: true,
    guarded: false,
    holder: sources("guidelines"),
  },
  {
    id: "research-notes",
    group: "chat",
    label: "Research notes and stored papers",
    line: "Search the project's own notes and the papers stored on this machine.",
    initial: true,
    guarded: false,
    holder: sources("opentwin-knowledge"),
  },
  {
    id: "disease-figures",
    group: "chat",
    label: "World disease figures",
    // Shown under "Goes online", with its own line, when a remote server is
    // what chat would ask (`feature-switch-view.ts`).
    line: "Answer with population figures from the Global Burden of Disease study (GBD 2023), imported and read on this machine.",
    initial: false,
    guarded: true,
    holder: sources("gbd"),
  },
  {
    id: "synthetic-cohort",
    group: "chat",
    label: "Synthetic cohort",
    line: "Read and compare the records of synthetic people. No real person.",
    initial: true,
    guarded: false,
    holder: sources("cohort-records", "cohort-analytics"),
  },
  {
    id: "specialists",
    group: "chat",
    label: "Specialists",
    line: "Offer the named specialists, each with its own tools and reading.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "skills",
    group: "chat",
    label: "Skills",
    line: "Run the ready-made skills and your own from the / list and in scheduled tasks.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "suggested-questions",
    group: "chat",
    label: "Suggested questions",
    line: "Show a few first questions above an empty chat.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "voice",
    group: "chat",
    label: "Voice",
    line: "Speak a question to the speech service on this machine, and have answers read aloud by a voice on your device.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "pubmed",
    group: "online",
    label: "PubMed",
    line: "Search published articles online. The search terms go to NCBI, the US National Library of Medicine.",
    initial: false,
    guarded: true,
    holder: { by: "live-source", id: "pubmed" },
    need: "online",
  },
  {
    id: "ensembl",
    group: "online",
    label: "Ensembl",
    line: "Look up one gene or variant online. The gene symbol or rsID goes to Ensembl.",
    initial: false,
    guarded: true,
    holder: { by: "live-source", id: "ensembl" },
    need: "online",
  },
  {
    id: "usage-statistics",
    group: "online",
    label: "Usage statistics",
    line: "Send how TwinLLM is used to PostHog, a statistics service.",
    // It sends data to another machine, so it waits for a yes.
    initial: false,
    guarded: true,
    holder: CHOICES,
    need: "online",
  },
  {
    id: "body-3d",
    group: "twin",
    label: "3D body",
    line: "Show the body in 3D on Your Twin, in chat and in Twin Recap.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "anatomy",
    group: "twin",
    label: "Anatomy",
    line: "Show organs, bones, vessels and nerves inside the body, with Take apart and the CT view.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "live-vitals",
    group: "twin",
    label: "Live vitals",
    line: "Make the heart beat at a heart rate and show moving particles. Illustrative, not a measurement.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "your-day",
    group: "twin",
    label: "Your Day and Twin Replay",
    line: "Replay a day, or up to a year, on the body with its charts.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "twin-recap",
    group: "twin",
    label: "Twin Recap",
    line: "Tell your days as a story of cards you can save.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "street-map",
    group: "twin",
    label: "Street map in Twin Recap",
    line: "Draw a walk on a street map in Twin Recap. The map is read from files on this machine.",
    initial: true,
    guarded: true,
    holder: CHOICES,
  },
  {
    id: "kiosk",
    group: "twin",
    label: "Kiosk",
    line: "A full-screen show of a synthetic person for visitors, open without sign-in.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "scheduled-tasks",
    group: "background",
    label: "Scheduled tasks",
    line: "Ask a saved question at set times and keep the answer.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "activity-tray",
    group: "background",
    label: "Activity tray and notices",
    line: "Show running jobs in a tray and tell you when one ends.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "dashboard",
    group: "pages",
    label: "Dashboard",
    line: "One page with your wearables, a day and your recent chats.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "search",
    group: "pages",
    label: "Search across chats",
    line: "Find old chats and pages by their words and their meaning.",
    initial: true,
    guarded: false,
    holder: CHOICES,
  },
  {
    id: "lab",
    group: "pages",
    label: "The Lab",
    line: "Evaluations, ratings and the synthetic patient generator.",
    initial: true,
    guarded: false,
    holder: CHOICES,
    need: "website",
  },
];

const BY_ID: ReadonlyMap<string, FeatureSwitch> = new Map(
  FEATURE_SWITCHES.map((feature) => [feature.id, feature]),
);

export const isFeatureId = (value: unknown): value is FeatureId =>
  typeof value === "string" && BY_ID.has(value);

export const featureSwitch = (id: FeatureId): FeatureSwitch => {
  const found = BY_ID.get(id);
  if (found === undefined) throw new Error(`unknown feature: ${id}`);
  return found;
};

/**
 * The switches held by the list of choices whose feature asks the server
 * check. Add an id here in the change that makes its feature ask.
 */
const ASKED_CHOICES: ReadonlySet<FeatureId> = new Set([
  "ct-scans",
  "specialists",
  "skills",
  "suggested-questions",
  "voice",
  "usage-statistics",
]);

/**
 * Whether Get started and Settings show a switch. A switch appears only once
 * turning it off really stops the work: every switch held by a store that
 * existed before this list, and those of the list of choices that are asked.
 */
export const featureShown = (feature: FeatureSwitch): boolean =>
  feature.holder.by !== "choices" || ASKED_CHOICES.has(feature.id);

/** A group's switches, in the list's order. */
export const featuresOfGroup = (group: FeatureGroupId): readonly FeatureSwitch[] =>
  FEATURE_SWITCHES.filter((feature) => feature.group === group);

// --- the list of choices ----------------------------------------------------------

/** What a person changed, for switches held by the list of choices. */
export type FeatureChoices = Readonly<Partial<Record<FeatureId, boolean>>>;

const heldByChoices = (id: FeatureId): boolean =>
  featureSwitch(id).holder.by === "choices";

/**
 * The stored column, read: entries are `<id>:on` or `<id>:off`. Anything else
 * is dropped, and so is an id that no longer exists or is held by another
 * store. The last entry for an id wins.
 */
export const choicesFromStored = (raw: unknown): FeatureChoices => {
  if (!Array.isArray(raw)) return {};
  const choices: Partial<Record<FeatureId, boolean>> = {};
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const cut = entry.lastIndexOf(":");
    const id = entry.slice(0, cut);
    const value = entry.slice(cut + 1);
    if (cut < 1 || !isFeatureId(id) || !heldByChoices(id)) continue;
    if (value === "on") choices[id] = true;
    if (value === "off") choices[id] = false;
  }
  return choices;
};

/**
 * The column for a list of choices, in the list's order. A choice equal to
 * the switch's `initial` is still kept: it is what the person chose, and it
 * stays theirs if `initial` changes later.
 */
export const storedFromChoices = (choices: FeatureChoices): string[] =>
  FEATURE_IDS.flatMap((id) => {
    const value = choices[id];
    return value === undefined || !heldByChoices(id)
      ? []
      : [`${id}:${value ? "on" : "off"}`];
  });

/** Stored entries, cleaned: one per switch, in the list's order. */
export const normaliseFeatureChoices = (raw: unknown): string[] =>
  storedFromChoices(choicesFromStored(raw));

// --- what is on -------------------------------------------------------------------

/** Everything a person has chosen, from the profile's columns. */
export type FeatureStores = Readonly<{
  choices: FeatureChoices;
  /** The effective switched-off knowledge sources, opt-in ones included. */
  disabledSources: readonly KnowledgeSourceId[];
  liveSources: readonly LiveSourceId[];
  twinNotesOff: boolean;
}>;

/** The profile's columns as stored; a missing row is every column missing. */
export type StoredFeatureRow = Readonly<{
  featureChoices?: unknown;
  disabledSources?: unknown;
  optedInSources?: unknown;
  liveSources?: unknown;
  twinNotesOff?: unknown;
}>;

export const storesFromRow = (row: StoredFeatureRow): FeatureStores => ({
  choices: choicesFromStored(row.featureChoices),
  disabledSources: disabledFromStored(row),
  liveSources: normaliseLiveSources(row.liveSources),
  twinNotesOff: row.twinNotesOff === true,
});

/** What someone who never chose anything has. */
export const NO_CHOICES: FeatureStores = storesFromRow({});

/** What this server allows, whatever a person chose. */
export type ServerLimits = Readonly<{
  /** Local-only mode: nothing may go to another machine. */
  localOnly: boolean;
  /** The Mac app's server, which leaves the website's own pages out. */
  appMode: boolean;
}>;

/** Whether the server allows a feature at all. A switch can narrow this, never widen it. */
export const serverAllows = (id: FeatureId, limits: ServerLimits): boolean => {
  switch (featureSwitch(id).need) {
    case "online":
      return !limits.localOnly;
    case "website":
      return !limits.appMode;
    case undefined:
      return true;
  }
};

/** What the person chose for a switch, before the server's own limits. */
export const featureChosen = (id: FeatureId, stores: FeatureStores): boolean => {
  const feature = featureSwitch(id);
  switch (feature.holder.by) {
    case "choices":
      return stores.choices[id] ?? feature.initial;
    case "knowledge-sources": {
      const off = normaliseDisabledSources(stores.disabledSources);
      return feature.holder.ids.every((source) => !off.includes(source));
    }
    case "live-source":
      return stores.liveSources.includes(feature.holder.id);
    case "twin-notes":
      return !stores.twinNotesOff;
  }
};

/**
 * Whether a feature is on for a person. `stores` is null when their choices
 * could not be read: then a guarded switch is off and the rest follow
 * `initial`, so a failed read never opens personal data or a lookup.
 */
export const featureOn = (
  id: FeatureId,
  stores: FeatureStores | null,
  limits: ServerLimits,
): boolean => {
  if (!serverAllows(id, limits)) return false;
  const feature = featureSwitch(id);
  if (stores === null) return !feature.guarded && feature.initial;
  return featureChosen(id, stores);
};

/** Every switch that is off for a person, in the list's order. */
export const featuresOff = (
  stores: FeatureStores | null,
  limits: ServerLimits,
): readonly FeatureId[] => FEATURE_IDS.filter((id) => !featureOn(id, stores, limits));

/** "3 of 8 on" for a group, counted over what the server allows. */
export const groupOnCount = (
  group: FeatureGroupId,
  stores: FeatureStores | null,
  limits: ServerLimits,
): Readonly<{ on: number; total: number }> => {
  const usable = featuresOfGroup(group).filter((feature) =>
    serverAllows(feature.id, limits),
  );
  return {
    on: usable.filter((feature) => featureOn(feature.id, stores, limits)).length,
    total: usable.length,
  };
};

/**
 * The stores with one switch turned on or off. A switch held by knowledge
 * sources moves each of them, and what a source requires moves with it, as
 * on Settings today.
 */
export const setFeature = (
  stores: FeatureStores,
  id: FeatureId,
  on: boolean,
): FeatureStores => {
  const { holder } = featureSwitch(id);
  switch (holder.by) {
    case "choices":
      return { ...stores, choices: { ...stores.choices, [id]: on } };
    case "knowledge-sources":
      return {
        ...stores,
        disabledSources: holder.ids.reduce(
          (disabled, source) => setSourceEnabled(disabled, source, on),
          stores.disabledSources,
        ),
      };
    case "live-source":
      return {
        ...stores,
        liveSources: setLiveSourceEnabled(stores.liveSources, holder.id, on),
      };
    case "twin-notes":
      return { ...stores, twinNotesOff: !on };
  }
};
