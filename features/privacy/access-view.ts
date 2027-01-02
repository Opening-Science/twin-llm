import {
  EMPTY_VALUE,
  formatNumber,
  formatTimestamp,
  formatUtcCell,
} from "@/infrastructure/format-measure";
import {
  PERSONAL_READ_PURPOSES,
  PERSONAL_READ_TOOL_PREFIX,
  type PersonalReadPurpose,
} from "@/infrastructure/personal-read-audit";
import { toolTitle } from "@/infrastructure/tool-titles";
import { UI_CONTEXT_AUDIT_TOOL } from "@/infrastructure/ui-context";
import {
  isWearableSourceId,
  WEARABLE_SOURCE_LABEL,
} from "@/infrastructure/wearable-provenance";
import { WEARABLE_SOURCES_TOOL_PREFIX } from "@/infrastructure/wearable-source-audit";
import {
  GBD_ESTIMATE_TOOL,
  GBD_PROFILE_MAP_AUDIT_TOOL,
  GBD_PROFILE_TOOL,
} from "@/packages/gbd-local/constants";

/**
 * What Customize · Privacy shows of the audit chain under "Who read your
 * data": every event this app recorded for one person, said in plain words.
 * One line per kind of event with running totals, then the latest events.
 * Pure; the page reads the rows and the section renders this.
 *
 * Only an event's name, time and row count reach the view: no digest, no
 * subject, no session. What the chain cannot show is said on the page too
 * (`ACCESS_LIMITS`): a read by another program on this computer leaves no
 * row.
 */

/**
 * What an event was, for the person reading the list. "Sent" only where the
 * name proves it: a request to a hosted model or a remote embedding writes the
 * same name when it was stopped (#356), so it is "Sent or stopped". A file or
 * the share menu is "Exported": nobody knows where it went from there.
 */
export type AccessGroup =
  | "Read"
  | "Changed"
  | "Sent"
  | "Sent or stopped"
  | "Exported"
  | "Lock"
  | "Consent"
  | "Refused"
  | "Reference"
  | "Other";

export type AccessDescription = Readonly<{
  group: AccessGroup;
  /** Who or what did it, as far as the event's name says. */
  who: string;
  /** What was done, in a few words. */
  what: string;
}>;

/** One kind of event with its totals, as the store's `groupBy` gives it. */
export type AccessTotal = Readonly<{
  tool: string;
  events: number;
  rows: number;
  first: Date | null;
  last: Date | null;
}>;

/** One audit row's plain fields. No digest, no subject. */
export type AccessRow = Readonly<{
  seq: bigint | number;
  ts: Date;
  tool: string;
  rowCount: number;
}>;

export type AccessTotalView = Readonly<{
  key: string;
  what: string;
  who: string;
  group: AccessGroup;
  events: string;
  rows: string;
  /** UTC, without the zone: the column heading names it. */
  since: string;
  last: string;
}>;

export type AccessEventView = Readonly<{
  key: string;
  when: string;
  group: AccessGroup;
  who: string;
  what: string;
  /** Null when the event's stored count is not of rows (`countsRows`). */
  rows: string | null;
  /** The event's own name in the audit chain, for anyone checking it. */
  name: string;
}>;

/** Kinds of event in sight; the others are folded. */
export const TOTALS_IN_SIGHT = 5;

export type AccessView = Readonly<{
  /** The first kinds of event, reads before the rest, the latest first. */
  totals: readonly AccessTotalView[];
  /** The other kinds, in the same order. */
  moreTotals: readonly AccessTotalView[];
  /** What the other kinds are, for their fold: "read, sent, lock"; "" for none. */
  moreGroups: string;
  events: readonly AccessEventView[];
  /** Set when there are more events than `events` shows. */
  shownOf: string | null;
}>;

/** The limit that is always in sight, under the heading. */
export const ACCESS_MAIN_LIMIT =
  "If another program on this computer reads your data, such as a database tool or a coding agent, it leaves no entry here.";

/** Always in sight too: "not saved" must not read as "no trace" (`chat.effort`). */
export const ACCESS_INCOGNITO_NOTE =
  "An incognito chat isn't saved, but each answer a model gives there still adds at least one entry here, without your question or the answer.";

/** What else this list cannot show; folded under the main limit. */
export const ACCESS_LIMITS: readonly string[] = [
  "Only what happened under your sign-in is listed, so a read of your data under another sign-in isn't. A tool the model ran in your chat is listed, even when it read other people's records.",
  "When a chat question is refused before it starts, your wearable summary may be read without an entry. No model gets it.",
  "For a Twin Recap picture you share, it can't show which app you picked, or whether you closed the menu without sharing.",
  "Version 0.1.0 kept no list of what left this computer, so a world disease figures lookup asked for then may have been sent.",
  "The record can be checked for entries that were changed or removed. It can't yet be proven complete.",
];

/** `oura-sleep` as "oura sleep": a name's own words when no label is known. */
const words = (name: string): string => name.replace(/[-_.]+/g, " ").trim();

const sentenceCase = (text: string): string =>
  text === "" ? text : `${text[0]?.toUpperCase() ?? ""}${text.slice(1)}`;

const after = (tool: string, prefix: string): string => tool.slice(prefix.length);

const APP = "This app";
const MODEL = "The model, in a chat";
/** The record holds the sign-in an event ran under, not who sat at the keyboard. */
const PERSON = "Your sign-in";
const PHONE = "Your paired phone";

const WITH_PASSPHRASE = "Whoever entered the passphrase";
const WITH_RECOVERY_CODE = "Whoever entered the recovery code";
/** The browser may ask for the computer's password instead of a finger. */
const WITH_FINGERPRINT =
  "Whoever confirmed on this computer, by fingerprint, face, password or PIN";
const WITH_APP = "An app on this computer that you allowed";

/**
 * Every purpose a personal read can name (`personal-read-audit.ts`). Typed
 * by the purposes, so a new one does not compile without its words here.
 */
export const PERSONAL_READ_LABELS: Readonly<Record<PersonalReadPurpose, string>> = {
  "wearables-summary": "Your wearable summary",
  "wearables-detail": "Your wearable charts",
  "genome-report": "Genome report",
  "connectors-page": "Connectors page",
  "dashboard-page": "Dashboard",
  "today-page": "Today",
  "health-page": "Health",
  "day-replay": "Your Day replay",
  "day-range": "Your Day, a range of days",
  "sync-oura": "Oura sync stored",
  "sync-whoop": "WHOOP sync stored",
  "sync-google-health": "Google Health sync stored",
  "subject-whoop-summary": "WHOOP summary of another scanned person",
  "twin-recap": "Twin Recap",
  "twin-recap-routes": "Walks on the Twin Recap",
};

const isPurpose = (value: string): value is PersonalReadPurpose =>
  (PERSONAL_READ_PURPOSES as readonly string[]).includes(value);

/** A sync reads from the provider and writes here; the other purposes read. */
const personalRead = (purpose: string): AccessDescription => ({
  group: purpose.startsWith("sync-") ? "Changed" : "Read",
  who: APP,
  what: isPurpose(purpose) ? PERSONAL_READ_LABELS[purpose] : sentenceCase(words(purpose)),
});

/**
 * The lock's events. An unlock is whoever knew the passphrase: the record
 * cannot say it was the person themselves.
 */
const VAULT: Readonly<Record<string, Readonly<{ who: string; what: string }>>> = {
  "vault.setup": { who: PERSON, what: "Passphrase set" },
  "vault.unlock": { who: WITH_PASSPHRASE, what: "Unlocked" },
  "vault.lock.manual": { who: PERSON, what: "Locked" },
  "vault.lock.idle": { who: APP, what: "Locked after no use" },
  "vault.recovery_used": { who: WITH_RECOVERY_CODE, what: "Recovery code used" },
  "vault.migrate": { who: PERSON, what: "Stored data encrypted" },
  "vault.rotate.start": { who: PERSON, what: "Key change started" },
  "vault.rotate": { who: PERSON, what: "Key changed" },
  "vault.unlock.passkey": { who: WITH_FINGERPRINT, what: "Unlocked" },
  "vault.unlock.device": { who: WITH_APP, what: "Unlocked" },
  "vault.passkey.added": { who: PERSON, what: "Fingerprint unlock added" },
  "vault.passkey.removed": { who: PERSON, what: "Fingerprint unlock removed" },
  "vault.device.added": { who: PERSON, what: "App allowed to unlock your data" },
  "vault.device.removed": {
    who: PERSON,
    what: "App no longer allowed to unlock your data",
  },
};

const REFUSED_UNLOCK: Readonly<Record<string, string>> = {
  "vault.unlock.passkey.refused": "Refused: unlock with a fingerprint",
  "vault.unlock.device.refused": "Refused: unlock from an app",
};

/**
 * A chat that got the person's wearable summary, or a page that showed it. The
 * event's name lists the sources (`wearable.sources.oura+whoop`), not which of
 * the two it was, so the words say both.
 */
const wearableSummary = (sources: string): AccessDescription => ({
  group: "Read",
  who: APP,
  what: `Wearable summary, used in a chat or on a page: ${sources
    .split("+")
    .map((id) =>
      isWearableSourceId(id) ? WEARABLE_SOURCE_LABEL[id] : sentenceCase(words(id)),
    )
    .join(", ")}`,
});

/** Names that are exactly one thing. Checked before the families below. */
const EXACT: Readonly<Record<string, AccessDescription>> = {
  // It records what the chat was told about the screen; it reads nothing.
  [UI_CONTEXT_AUDIT_TOOL]: {
    group: "Other",
    who: APP,
    what: "Chat: which panels and views were open",
  },
  "search.threads": { group: "Read", who: PERSON, what: "Thread search" },
  "thread.export.check": { group: "Read", who: PERSON, what: "Thread export checked" },
  "thread.export": { group: "Exported", who: PERSON, what: "Thread exported" },
  "thread.pdf": { group: "Exported", who: PERSON, what: "Thread saved as PDF" },
  "thread.delete": { group: "Changed", who: PERSON, what: "Thread deleted" },
  "settings.set": { group: "Changed", who: PERSON, what: "Setting changed" },
  "live.sources.set": { group: "Changed", who: PERSON, what: "Live lookups switched" },
  // Written for every call, also a refused or cached one. What really went out
  // has its own `disclosure.public-lookup` event.
  "live.pubmed_search": {
    group: "Reference",
    who: MODEL,
    what: "PubMed lookup asked for",
  },
  "live.ensembl_lookup": {
    group: "Reference",
    who: MODEL,
    what: "Ensembl lookup asked for",
  },
  // A stopped export; one that was made is `thread.export`.
  "disclosure.export-file": {
    group: "Refused",
    who: APP,
    what: "Thread export stopped",
  },
  "disclosure.recap-picture": {
    group: "Exported",
    who: PERSON,
    what: "Twin Recap picture saved or opened to share",
  },
  // The one disclosure that comes in.
  "disclosure.ark-release": {
    group: "Read",
    who: APP,
    what: "Genome report received from your Ark",
  },
  "provider.personal_data_sent": {
    group: "Sent or stopped",
    who: APP,
    what: "Request to a hosted model",
  },
  "learning.consent.grant": { group: "Consent", who: PERSON, what: "Consent given" },
  "learning.consent.withdraw": {
    group: "Consent",
    who: PERSON,
    what: "Consent withdrawn",
  },
  "personal-data.review": { group: "Read", who: PERSON, what: "Import reviewed" },
  "personal-data.list": { group: "Read", who: PERSON, what: "Imported data listed" },
  "personal-data.save": { group: "Changed", who: PERSON, what: "Import saved" },
  "personal-data.rename": { group: "Changed", who: PERSON, what: "Import renamed" },
  "personal-data.delete": { group: "Changed", who: PERSON, what: "Import deleted" },
  "app.readings.stored": {
    group: "Changed",
    who: PHONE,
    what: "Apple Health readings stored",
  },
  "genome.report.store": { group: "Changed", who: APP, what: "Genome report stored" },
  "vitronic.sync": { group: "Changed", who: APP, what: "Body scan sync" },
  "vitronic.import": { group: "Changed", who: PERSON, what: "Body scan imported" },
  "vitronic.scan.delete": { group: "Changed", who: PERSON, what: "Body scan deleted" },
  "gbd.import": { group: "Changed", who: PERSON, what: "Population data imported" },
  "gbd.delete": { group: "Changed", who: PERSON, what: "Population data deleted" },
  // Population figures imported on this machine: a look-up, no read of the person's data.
  [GBD_ESTIMATE_TOOL]: {
    group: "Reference",
    who: MODEL,
    what: toolTitle(GBD_ESTIMATE_TOOL),
  },
  [GBD_PROFILE_TOOL]: {
    group: "Reference",
    who: MODEL,
    what: toolTitle(GBD_PROFILE_TOOL),
  },
  [GBD_PROFILE_MAP_AUDIT_TOOL]: {
    group: "Reference",
    who: MODEL,
    what: "Made a map from imported world disease figures",
  },
};

/** Reads a page of this app makes for what it draws, by the start of the name. */
const PAGE_READS: readonly (readonly [prefix: string, page: string])[] = [
  ["digital-twin.", "Digital twin page"],
  ["biomarkers.", "Biomarker page"],
  ["data-explorer.", "Data page"],
];

/** Written through `recordCheckedRequest`, for a request that went and for one that was stopped. */
const MAY_BE_STOPPED: ReadonlySet<string> = new Set([
  "disclosure.hosted-model",
  "disclosure.embedding",
]);

const family = (tool: string): AccessDescription | null => {
  if (tool.startsWith("vault.")) {
    const known = VAULT[tool];
    return {
      group: "Lock",
      who: known?.who ?? APP,
      what: known?.what ?? sentenceCase(words(tool)),
    };
  }
  if (tool.startsWith(PERSONAL_READ_TOOL_PREFIX)) {
    return personalRead(after(tool, PERSONAL_READ_TOOL_PREFIX));
  }
  if (tool.startsWith(WEARABLE_SOURCES_TOOL_PREFIX)) {
    return wearableSummary(after(tool, WEARABLE_SOURCES_TOOL_PREFIX));
  }
  if (tool.startsWith("disclosure.")) {
    return {
      group: MAY_BE_STOPPED.has(tool) ? "Sent or stopped" : "Sent",
      who: APP,
      what: `Listed under What left this computer (${words(after(tool, "disclosure."))})`,
    };
  }
  if (tool.startsWith("app.link.moved.")) {
    return {
      group: "Changed",
      who: PHONE,
      what: `Wearable link moved here (${words(after(tool, "app.link.moved."))})`,
    };
  }
  if (tool.startsWith("task.")) {
    return {
      group: "Changed",
      who: PERSON,
      what: `Scheduled task ${words(after(tool, "task."))}`,
    };
  }
  if (tool.startsWith("vitronic.")) {
    return {
      group: "Read",
      who: APP,
      what: `Body scan: ${words(after(tool, "vitronic."))}`,
    };
  }
  if (tool.startsWith("ark.")) {
    return { group: "Read", who: APP, what: `Ark: ${words(after(tool, "ark."))}` };
  }
  if (tool.startsWith("genome.")) {
    return {
      group: "Read",
      who: MODEL,
      what: `Genome: ${words(after(tool, "genome."))}`,
    };
  }
  for (const [prefix, page] of PAGE_READS) {
    if (tool.startsWith(prefix)) {
      return { group: "Read", who: APP, what: `${page}: ${words(after(tool, prefix))}` };
    }
  }
  if (tool.startsWith("skill.")) {
    return {
      group: "Other",
      who: APP,
      what: `Skill used in a chat: ${words(after(tool, "skill."))}`,
    };
  }
  if (tool.startsWith("chat.")) {
    return { group: "Other", who: APP, what: `Chat: ${words(after(tool, "chat."))}` };
  }
  // The remote IHME server; figures imported here are named in `EXACT`. Written
  // for every call; since #345 a question that went out also has
  // `disclosure.remote-tool`. An older event cannot tell (`ACCESS_LIMITS`).
  if (tool.startsWith("gbd.")) {
    return {
      group: "Reference",
      who: MODEL,
      what: "World disease figures lookup asked for",
    };
  }
  if (tool.startsWith("knowledge.")) {
    return {
      group: "Reference",
      who: MODEL,
      what: `Reference lookup: ${words(tool.slice(tool.indexOf(".") + 1))}`,
    };
  }
  return null;
};

/**
 * One audit event name in plain words. A refusal is the app's, whatever it
 * refused and whoever asked; a name without a dot is one of the model's
 * closed tools; a name nothing here knows is shown as it is, never hidden.
 */
export const describeAccess = (tool: string): AccessDescription => {
  const exact = EXACT[tool];
  if (exact !== undefined) return exact;
  const refusedUnlock = REFUSED_UNLOCK[tool];
  if (refusedUnlock !== undefined) {
    return { group: "Refused", who: APP, what: refusedUnlock };
  }
  if (/[._]refused$/.test(tool)) {
    return {
      group: "Refused",
      who: APP,
      what: `Refused: ${words(tool.replace(/[._]refused$/, ""))}`,
    };
  }
  if (tool.includes(".locked.skip.")) {
    return {
      group: "Refused",
      who: APP,
      what: `Skipped while locked: ${words(tool.slice(tool.indexOf(".locked.skip.") + 13))}`,
    };
  }
  const known = family(tool);
  if (known !== null) return known;
  if (/^[a-z][a-z0-9_]*$/.test(tool)) {
    return { group: "Read", who: MODEL, what: toolTitle(tool) };
  }
  return { group: "Other", who: APP, what: tool };
};

/** Reads first, then what changed or left, each by its latest event. */
const GROUP_ORDER: readonly AccessGroup[] = [
  "Read",
  "Sent",
  "Sent or stopped",
  "Exported",
  "Changed",
  "Consent",
  "Lock",
  "Refused",
  "Reference",
  "Other",
];

/**
 * Whether an event's stored count is of rows. The wearable summary's is of
 * source decisions (`wearable-source-audit.ts`): 0 for a body scan alone, which
 * would read as if nothing had been read.
 */
const countsRows = (tool: string): boolean =>
  !tool.startsWith(WEARABLE_SOURCES_TOOL_PREFIX);

const totalView = (total: AccessTotal): AccessTotalView => {
  const described = describeAccess(total.tool);
  return {
    key: total.tool,
    what: described.what,
    who: described.who,
    group: described.group,
    events: formatNumber(total.events, 0),
    rows: countsRows(total.tool) ? formatNumber(total.rows, 0) : EMPTY_VALUE,
    since: formatUtcCell(total.first),
    last: formatUtcCell(total.last),
  };
};

const byGroupThenLatest = (a: AccessTotal, b: AccessTotal): number => {
  const group =
    GROUP_ORDER.indexOf(describeAccess(a.tool).group) -
    GROUP_ORDER.indexOf(describeAccess(b.tool).group);
  if (group !== 0) return group;
  const latest = (b.last?.getTime() ?? 0) - (a.last?.getTime() ?? 0);
  return latest !== 0 ? latest : a.tool.localeCompare(b.tool);
};

const eventView = (row: AccessRow): AccessEventView => {
  const described = describeAccess(row.tool);
  return {
    key: String(row.seq),
    when: formatTimestamp(row.ts),
    group: described.group,
    who: described.who,
    what: described.what,
    rows: countsRows(row.tool) ? formatNumber(row.rowCount, 0) : null,
    name: row.tool,
  };
};

/**
 * `totals` cover every event of the person; `latest` are the newest rows,
 * newest first.
 */
export const accessView = (
  totals: readonly AccessTotal[],
  latest: readonly AccessRow[],
): AccessView => {
  const all = totals.reduce((sum, total) => sum + total.events, 0);
  const sorted = [...totals].sort(byGroupThenLatest).map(totalView);
  return {
    totals: sorted.slice(0, TOTALS_IN_SIGHT),
    moreTotals: sorted.slice(TOTALS_IN_SIGHT),
    moreGroups: [...new Set(sorted.slice(TOTALS_IN_SIGHT).map((row) => row.group))]
      .join(", ")
      .toLowerCase(),
    events: latest.map(eventView),
    shownOf:
      all > latest.length
        ? `The latest ${formatNumber(latest.length, 0)} of ${formatNumber(all, 0)} events.`
        : null,
  };
};
