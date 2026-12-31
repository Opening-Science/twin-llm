import {
  FEATURE_GROUPS,
  FEATURE_SWITCHES,
  type FeatureGroupId,
  type FeatureId,
  type FeatureStores,
  type FeatureSwitch,
  featureShown,
  featureSwitch,
  NO_CHOICES,
  type ServerLimits,
  serverAllows,
  setFeature,
} from "./feature-switches";
import type { GbdSource } from "./gbd-source";
import {
  ALL_KNOWLEDGE_SOURCES,
  GBD_ONLINE,
  isOptInSource,
  type KnowledgeSourceId,
  normaliseDisabledSources,
  setSourceEnabled,
} from "./knowledge-sources";
import {
  LIVE_SOURCES,
  LIVE_SOURCES_LOCAL_ONLY_NOTE,
  liveLookupConfirmText,
} from "./live-sources";

/**
 * What Get started and Settings draw for the feature switches: the list's
 * groups, each with its shown switches, how many are on, and for every switch
 * whether this server can use it, whether it may be changed here, and what is
 * asked before a riskier choice. Pure, so the server draws the first view and
 * the browser works it out again after a switch.
 *
 * Nothing here stores anything, and nothing here opens anything: a source the
 * data mode refuses stays refused by its own gate, whatever a switch says.
 */

export type SourceAvailability = Readonly<{ available: boolean; note: string | null }>;

/** Whether what a switch needs has its settings here, not whether it answers now. */
export type ServicesSetUp = Readonly<{
  voice: boolean;
  statistics: boolean;
  /** Whether any named specialist can run with this server's model provider. */
  specialists: boolean;
}>;

/** What this server allows, read once on the server. */
export type FeatureViewFacts = Readonly<{
  limits: ServerLimits;
  signedIn: boolean;
  availability: Readonly<Record<KnowledgeSourceId, SourceAvailability>>;
  /** Where chat would take the disease figures from (`gbd-source.ts`). */
  gbd: GbdSource;
  /** Services a switch needs that whoever runs this server sets up. */
  setUp: ServicesSetUp;
}>;

export type FeatureRow = Readonly<{
  id: FeatureId;
  label: string;
  /** What the switch does, in one plain line. */
  line: string;
  /** For something that leaves this machine: who receives it, and what is never sent. */
  details: readonly string[];
  /**
   * What each source under the switch reads, in the words its own row carried
   * before the sources shared one list. Settings shows it; Get started keeps
   * to the one plain line.
   */
  covers: readonly string[];
  on: boolean;
  /** Part of what the switch covers is on and part is off. */
  partly: boolean;
  /** What someone who never chose has. */
  safeDefault: boolean;
  isDefault: boolean;
  /** Why this server cannot use it at all; null when it can. */
  unavailable: string | null;
  /** Why it cannot be changed here; null when it can. */
  locked: string | null;
  /** Asked before it is turned on; null when turning it on is not the riskier way. */
  confirmOn: string | null;
}>;

export type FeatureGroupView = Readonly<{
  id: FeatureGroupId;
  label: string;
  /** Counted over the switches this server can use. */
  on: number;
  total: number;
  rows: readonly FeatureRow[];
}>;

const NOT_HERE = "Not available on this server.";
const SIGN_IN = "Sign in to change this.";
const WEBSITE_ONLY = "On the website only, not in the Mac app.";

/** Usage statistics is no public lookup, so local-only mode has its own words for it. */
const STATISTICS_LOCAL_ONLY_NOTE =
  "Off on this server: local-only mode sends no statistics.";

/** True when local-only mode is the reason, not something still to be set up. */
export const offInLocalOnly = (row: Pick<FeatureRow, "unavailable">): boolean =>
  row.unavailable === LIVE_SOURCES_LOCAL_ONLY_NOTE ||
  row.unavailable === STATISTICS_LOCAL_ONLY_NOTE;

const notAllowedNote = (feature: FeatureSwitch): string => {
  if (feature.need === "website") return WEBSITE_ONLY;
  return feature.id === "usage-statistics"
    ? STATISTICS_LOCAL_ONLY_NOTE
    : LIVE_SOURCES_LOCAL_ONLY_NOTE;
};

/** Why a service behind a switch cannot be used here; null when it can, or needs none. */
const notSetUpNote = (id: FeatureId, setUp: ServicesSetUp): string | null => {
  if (id === "voice" && !setUp.voice) return "Voice is not set up on this server.";
  if (id === "specialists" && !setUp.specialists) {
    return "The specialists run only on models from Ollama, which this server does not use.";
  }
  if (id === "usage-statistics" && !setUp.statistics) {
    return "Not set up on this server, so no statistics are sent.";
  }
  return null;
};

type Reading = Readonly<{ on: boolean; partly: boolean; unavailable: string | null }>;

const UNUSED: Omit<Reading, "unavailable"> = { on: false, partly: false };

/** The knowledge sources of a switch that this server can use. */
const usableSources = (
  ids: readonly KnowledgeSourceId[],
  facts: FeatureViewFacts,
): readonly KnowledgeSourceId[] => ids.filter((id) => facts.availability[id].available);

const read = (
  feature: FeatureSwitch,
  stores: FeatureStores,
  facts: FeatureViewFacts,
): Reading => {
  if (!serverAllows(feature.id, facts.limits)) {
    return {
      ...UNUSED,
      unavailable: notAllowedNote(feature),
    };
  }
  const missing = notSetUpNote(feature.id, facts.setUp);
  if (missing !== null) return { ...UNUSED, unavailable: missing };
  const { holder } = feature;
  switch (holder.by) {
    case "knowledge-sources": {
      const usable = usableSources(holder.ids, facts);
      const [first] = holder.ids;
      if (usable.length === 0) {
        const note = first === undefined ? null : facts.availability[first].note;
        return { ...UNUSED, unavailable: note ?? NOT_HERE };
      }
      const off = normaliseDisabledSources(stores.disabledSources);
      const on = usable.filter((id) => !off.includes(id)).length;
      // A switch reads as on while any part of it is: "off" must mean off.
      return { on: on > 0, partly: on > 0 && on < usable.length, unavailable: null };
    }
    case "live-source":
      return {
        on: stores.liveSources.includes(holder.id),
        partly: false,
        unavailable: null,
      };
    case "twin-notes":
      return { on: !stores.twinNotesOff, partly: false, unavailable: null };
    case "choices":
      return {
        on: stores.choices[feature.id] ?? feature.initial,
        partly: false,
        unavailable: null,
      };
  }
};

/**
 * What the statistics events carry: `analytics-events.ts` and
 * `features/chat/generation-analytics.ts` on the server, and
 * `features/analytics/analytics-privacy.ts` and
 * `features/app-shell/thread-bar.tsx` in the browser. Keep them in step.
 */
const STATISTICS_DETAILS: readonly string[] = [
  "Sent to PostHog: for each question your account ID, the chat's ID, the models, whether each answer finished, their timing and counts, and whether wearable or scan data was used. Where page statistics are set up, also your IP address, details of your browser and screen, when you copy a chat's link, and the addresses of the pages you open. An address can name the organ, scan, day, skill or synthetic person shown, and what you searched for in the list of synthetic people.",
  "Never sent: the text of a question or an answer, or a measured value.",
];

const details = (feature: FeatureSwitch): readonly string[] => {
  if (feature.id === "usage-statistics") return STATISTICS_DETAILS;
  const { holder } = feature;
  if (holder.by !== "live-source") return [];
  const source = LIVE_SOURCES.find((candidate) => candidate.id === holder.id);
  return source === undefined
    ? []
    : [`Sent to ${source.recipient}: ${source.sends}`, `Never sent: ${source.keeps}`];
};

/** True of the old two-switch list only: one switch now turns both on together. */
const NEEDS_RECORDS = " Needs Subjects and observations on.";

const covers = (feature: FeatureSwitch): readonly string[] => {
  const { holder } = feature;
  // Its own line already says where the figures are read on this server.
  if (feature.id === "disease-figures") return [];
  if (holder.by !== "knowledge-sources") return [];
  const sources = ALL_KNOWLEDGE_SOURCES.filter((source) =>
    holder.ids.includes(source.id),
  );
  return sources.map((source) => {
    const description = source.description.replace(NEEDS_RECORDS, "");
    return sources.length === 1 ? description : `${source.label}: ${description}`;
  });
};

const FIGURES_SENT = "the measure, cause, place, year, age and sex you ask about";

const figuresGoOnline = (feature: FeatureSwitch, facts: FeatureViewFacts): boolean =>
  feature.id === "disease-figures" && facts.gbd === "remote";

/**
 * A switch as this server runs it. The disease figures are the one feature
 * that is read here on one server and asked online on another, so its group,
 * its line and the choice that counts follow what chat would really do. A yes
 * given while the figures were read here leaves the online switch off, and
 * turning it on asks.
 */
const asRun = (feature: FeatureSwitch, facts: FeatureViewFacts): FeatureSwitch =>
  figuresGoOnline(feature, facts)
    ? {
        ...feature,
        group: "online",
        holder: { by: "knowledge-sources", ids: [GBD_ONLINE] },
        line: `Answer with population figures from the Global Burden of Disease study. The IHME GBD server receives ${FIGURES_SENT}.`,
      }
    : feature;

const confirmOn = (feature: FeatureSwitch, facts: FeatureViewFacts): string | null => {
  const { holder } = feature;
  if (feature.id === "usage-statistics") {
    return "Turn on Usage statistics? How you use TwinLLM is then sent to PostHog with your account ID and, where page statistics are set up, your IP address.";
  }
  if (feature.id === "disease-figures") {
    return figuresGoOnline(feature, facts)
      ? `Turn on ${feature.label}? Sent to the IHME GBD server: ${FIGURES_SENT}.`
      : null;
  }
  if (holder.by === "live-source") {
    const source = LIVE_SOURCES.find((candidate) => candidate.id === holder.id);
    return source === undefined ? null : liveLookupConfirmText(source);
  }
  if (holder.by === "knowledge-sources" && holder.ids.some(isOptInSource)) {
    return `Turn on ${feature.label}? A model on this machine may then read it in your chats and skill runs. It is never sent to a hosted model, and you can turn it off again at any time.`;
  }
  return null;
};

const row = (
  feature: FeatureSwitch,
  stores: FeatureStores,
  facts: FeatureViewFacts,
): FeatureRow => {
  const now = read(feature, stores, facts);
  const safe = read(feature, NO_CHOICES, facts);
  return {
    id: feature.id,
    label: feature.label,
    line: feature.line,
    details: details(feature),
    covers: covers(feature),
    on: now.on,
    partly: now.partly,
    safeDefault: safe.on,
    isDefault: now.on === safe.on && !now.partly,
    unavailable: now.unavailable,
    locked: now.unavailable ?? (facts.signedIn ? null : SIGN_IN),
    confirmOn: confirmOn(feature, facts),
  };
};

/** The groups that have a shown switch, in the list's order. */
export const featureGroupViews = (
  stores: FeatureStores,
  facts: FeatureViewFacts,
): readonly FeatureGroupView[] => {
  const shown = FEATURE_SWITCHES.filter(featureShown).map((feature) =>
    asRun(feature, facts),
  );
  return FEATURE_GROUPS.flatMap((group): readonly FeatureGroupView[] => {
    const rows = shown
      .filter((feature) => feature.group === group.id)
      .map((feature) => row(feature, stores, facts));
    if (rows.length === 0) return [];
    const usable = rows.filter((entry) => entry.unavailable === null);
    return [
      {
        id: group.id,
        label: group.label,
        on: usable.filter((entry) => entry.on).length,
        total: usable.length,
        rows,
      },
    ];
  });
};

/**
 * Only what this server can use: a group keeps its usable switches, and a
 * group with none is left out. What is left out is counted for one quiet
 * line, never drawn as greyed-out rows.
 */
export const usableFeatureGroups = (
  groups: readonly FeatureGroupView[],
): Readonly<{ groups: readonly FeatureGroupView[]; hidden: number }> => {
  const shown = groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((entry) => entry.unavailable === null),
    }))
    .filter((group) => group.rows.length > 0);
  const all = groups.reduce((sum, group) => sum + group.rows.length, 0);
  const kept = shown.reduce((sum, group) => sum + group.rows.length, 0);
  return { groups: shown, hidden: all - kept };
};

/**
 * The line beside a group's name: how many of all its switches are on, and how
 * many this server cannot use, so an open group's rows add up.
 */
export const groupCountText = (group: FeatureGroupView): string => {
  if (group.total === 0) return "None available here";
  const unavailable = group.rows.filter((row) => row.unavailable !== null).length;
  const on = `${String(group.on)} of ${String(group.total + unavailable)} on`;
  return unavailable === 0 ? on : `${on}, ${String(unavailable)} unavailable`;
};

/** The one line for switches this machine cannot use yet. */
export const HIDDEN_FEATURES_NOTE =
  "More features show here once they're set up on this machine.";

/** How many usable switches differ from what someone who never chose has. */
export const changedFeatures = (groups: readonly FeatureGroupView[]): number =>
  groups
    .flatMap((group) => group.rows)
    .filter((entry) => entry.unavailable === null && !entry.isDefault).length;

/**
 * The stores after one switch. A switch over several knowledge sources moves
 * only the ones this server can use: a stored choice for the others is kept
 * as it is. Turning the disease figures on says yes to what this server does
 * with them; turning them off takes back both.
 */
export const withFeature = (
  stores: FeatureStores,
  id: FeatureId,
  on: boolean,
  facts: FeatureViewFacts,
): FeatureStores => {
  const feature = featureSwitch(id);
  const { holder } = on ? asRun(feature, facts) : feature;
  if (holder.by !== "knowledge-sources") return setFeature(stores, id, on);
  return {
    ...stores,
    disabledSources: usableSources(holder.ids, facts).reduce(
      (disabled, source) => setSourceEnabled(disabled, source, on),
      stores.disabledSources,
    ),
  };
};

/** Which store a switch's choice is saved through. */
export type FeatureSave = "knowledge-sources" | "live-sources" | "twin-notes" | "choices";

export const featureSave = (id: FeatureId): FeatureSave => {
  switch (featureSwitch(id).holder.by) {
    case "knowledge-sources":
      return "knowledge-sources";
    case "live-source":
      return "live-sources";
    case "twin-notes":
      return "twin-notes";
    case "choices":
      return "choices";
  }
};
