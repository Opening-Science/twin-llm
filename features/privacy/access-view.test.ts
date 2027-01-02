import { describe, expect, test } from "bun:test";

import { PERSONAL_DATA_SENT_AUDIT_TOOL } from "@/infrastructure/data-mode-policy";
import { DISCLOSURE_KINDS } from "@/infrastructure/disclosure-ledger";
import {
  PERSONAL_READ_PURPOSES,
  personalReadTool,
} from "@/infrastructure/personal-read-audit";
import { wearableSourcesTool } from "@/infrastructure/wearable-source-audit";
import { GBD_AUDIT_TOOL } from "@/packages/gbd-mcp/constants";
import { ENSEMBL_AUDIT_TOOL, PUBMED_AUDIT_TOOL } from "@/packages/live-sources/constants";

import {
  ACCESS_LIMITS,
  ACCESS_MAIN_LIMIT,
  accessView,
  type AccessRow,
  type AccessTotal,
  describeAccess,
  PERSONAL_READ_LABELS,
} from "./access-view";

const at = (day: number, hour: number): Date =>
  new Date(Date.UTC(2026, 11, day, hour, 0));

const total = (tool: string, events: number, last: Date, rows = events): AccessTotal => ({
  tool,
  events,
  rows,
  first: at(1, 8),
  last,
});

describe("an audit event's name in plain words", () => {
  test("every personal read purpose has its own words", () => {
    for (const purpose of PERSONAL_READ_PURPOSES) {
      const described = describeAccess(personalReadTool(purpose));
      expect(described.what).toBe(PERSONAL_READ_LABELS[purpose]);
      expect(described.who).toBe("This app");
    }
  });

  test("a page read is a read; a sync writes here, so it is a change", () => {
    expect(describeAccess("personal.read.dashboard-page").group).toBe("Read");
    expect(describeAccess("personal.read.sync-oura").group).toBe("Changed");
  });

  test("a read purpose added later is still shown, in its own words", () => {
    expect(describeAccess("personal.read.sleep-page")).toEqual({
      group: "Read",
      who: "This app",
      what: "Sleep page",
    });
  });

  test("a wearable summary given to a chat is a read, with its sources by name", () => {
    expect(describeAccess(wearableSourcesTool(["oura", "whoop"]))).toEqual({
      group: "Read",
      who: "This app",
      what: "Wearable summary, used in a chat or on a page: Oura, WHOOP",
    });
    expect(describeAccess(wearableSourcesTool(["google_health", "bodyloop"])).what).toBe(
      "Wearable summary, used in a chat or on a page: Google Health, BodyLoop",
    );
    // A source added later is still shown.
    expect(describeAccess("wearable.sources.new_ring").what).toBe(
      "Wearable summary, used in a chat or on a page: New ring",
    );
  });

  test("a name without a dot is a tool the model called in a chat", () => {
    expect(describeAccess("hrv_trend")).toEqual({
      group: "Read",
      who: "The model, in a chat",
      what: "Fitted an HRV trend",
    });
    expect(describeAccess("latest_by_loinc").what).toBe("Read latest values");
    // A tool without written words is spelled out, never shown raw.
    expect(describeAccess("new_tool").what).toBe("New tool");
  });

  test("an unlock is whoever knew the passphrase, not 'you'", () => {
    expect(describeAccess("vault.unlock").who).toBe("Whoever entered the passphrase");
    expect(describeAccess("vault.recovery_used").who).toBe(
      "Whoever entered the recovery code",
    );
    expect(describeAccess("vault.unlock.passkey")).toEqual({
      group: "Lock",
      who: "Whoever confirmed on this computer, by fingerprint, face, password or PIN",
      what: "Unlocked",
    });
    expect(describeAccess("vault.unlock.device").who).toBe(
      "An app on this computer that you allowed",
    );
    expect(describeAccess("vault.passkey.removed").what).toBe(
      "Fingerprint unlock removed",
    );
    expect(describeAccess("vault.lock.idle")).toEqual({
      group: "Lock",
      who: "This app",
      what: "Locked after no use",
    });
  });

  test("a refusal is the app's, whatever it refused", () => {
    expect(describeAccess("vault.unlock.refused")).toEqual({
      group: "Refused",
      who: "This app",
      what: "Refused: vault unlock",
    });
    expect(describeAccess("vault.unlock.passkey.refused").what).toBe(
      "Refused: unlock with a fingerprint",
    );
    expect(describeAccess("vault.unlock.device.refused").group).toBe("Refused");
    expect(describeAccess("genome.thread.export_refused").group).toBe("Refused");
    expect(describeAccess("vitronic.write.refused").group).toBe("Refused");
    expect(describeAccess("vitronic.scan.delete")).toMatchObject({
      group: "Changed",
      what: "Body scan deleted",
    });
    expect(describeAccess("vault.locked.skip.bodyloop-upload")).toEqual({
      group: "Refused",
      who: "This app",
      what: "Skipped while locked: bodyloop upload",
    });
  });

  test("what left this computer points at the ledger below", () => {
    expect(describeAccess("disclosure.public-lookup")).toEqual({
      group: "Sent",
      who: "This app",
      what: "Listed under What left this computer (public lookup)",
    });
    expect(describeAccess("disclosure.remote-tool").group).toBe("Sent");
    expect(describeAccess("thread.export").group).toBe("Exported");
  });

  test("a lookup's own event is not listed as sent: it is written when refused or cached too", () => {
    for (const tool of [PUBMED_AUDIT_TOOL, ENSEMBL_AUDIT_TOOL, GBD_AUDIT_TOOL]) {
      const described = describeAccess(tool);
      expect(described.group).toBe("Reference");
      expect(described.what).toEndWith("asked for");
    }
  });

  test("a name that also covers a stopped request does not say it was sent", () => {
    for (const tool of [
      "disclosure.hosted-model",
      "disclosure.embedding",
      PERSONAL_DATA_SENT_AUDIT_TOOL,
    ]) {
      expect(describeAccess(tool).group).toBe("Sent or stopped");
    }
    // Written only for an export that was stopped; a made one is `thread.export`.
    expect(describeAccess("disclosure.export-file")).toEqual({
      group: "Refused",
      who: "This app",
      what: "Thread export stopped",
    });
    expect(describeAccess("disclosure.ark-release").group).toBe("Read");
  });

  test("every kind of disclosure is told apart on purpose", () => {
    const groups = DISCLOSURE_KINDS.map(
      (kind) => [kind, describeAccess(`disclosure.${kind}`).group] as const,
    );
    expect(Object.fromEntries(groups)).toEqual({
      "hosted-model": "Sent or stopped",
      "vendor-sync": "Sent",
      "vendor-auth": "Sent",
      "export-file": "Refused",
      "recap-picture": "Exported",
      "ark-release": "Read",
      "remote-tool": "Sent",
      embedding: "Sent or stopped",
      telemetry: "Sent",
      "public-lookup": "Sent",
    });
  });

  test("consent, the phone and reference lookups are told apart", () => {
    expect(describeAccess("learning.consent.withdraw").group).toBe("Consent");
    expect(describeAccess("app.readings.stored").who).toBe("Your paired phone");
    expect(describeAccess("app.link.moved.oura").what).toBe(
      "Wearable link moved here (oura)",
    );
    expect(describeAccess("gbd.gbd_query")).toEqual({
      group: "Reference",
      who: "The model, in a chat",
      what: "World disease figures lookup asked for",
    });
    // Population figures imported here are no read of the person's own data.
    expect(describeAccess("gbd_estimate")).toEqual({
      group: "Reference",
      who: "The model, in a chat",
      what: "Looked up imported GBD estimates",
    });
    expect(describeAccess("gbd_profile").group).toBe("Reference");
    expect(describeAccess("gbd_profile.map").group).toBe("Reference");
    expect(describeAccess("knowledge.knowledge_search").group).toBe("Reference");
    expect(describeAccess("gbd.import").group).toBe("Changed");
  });

  test("a page's reads and a chat's own events get words, by the start of the name", () => {
    expect(describeAccess("digital-twin.day.list")).toEqual({
      group: "Read",
      who: "This app",
      what: "Digital twin page: day list",
    });
    expect(describeAccess("biomarkers.cohort.values").what).toBe(
      "Biomarker page: cohort values",
    );
    expect(describeAccess("data-explorer.subject.observations")).toEqual({
      group: "Read",
      who: "This app",
      what: "Data page: subject observations",
    });
    expect(describeAccess("skill.nutrition")).toEqual({
      group: "Other",
      who: "This app",
      what: "Skill used in a chat: nutrition",
    });
    expect(describeAccess("chat.effort").what).toBe("Chat: effort");
    expect(describeAccess("ui.context").what).toBe(
      "Chat: which panels and views were open",
    );
  });

  test("what the person did is recorded under their sign-in, not as them", () => {
    expect(describeAccess("thread.export").who).toBe("Your sign-in");
    expect(describeAccess("settings.set").who).toBe("Your sign-in");
    expect(describeAccess("vault.unlock").who).toBe("Whoever entered the passphrase");
  });

  test("a name nothing here knows is shown as it is, never hidden", () => {
    expect(describeAccess("Some.New-Thing")).toEqual({
      group: "Other",
      who: "This app",
      what: "Some.New-Thing",
    });
  });
});

describe("the view of one person's record", () => {
  const totals: readonly AccessTotal[] = [
    total("vault.unlock", 3, at(20, 9)),
    total("hrv_trend", 4, at(19, 9), 120),
    total("personal.read.dashboard-page", 1200, at(20, 10), 8400),
    total("disclosure.hosted-model", 2, at(18, 9)),
  ];
  const latest: readonly AccessRow[] = [
    { seq: 1209n, ts: at(20, 10), tool: "personal.read.dashboard-page", rowCount: 7 },
    { seq: 1208n, ts: at(20, 9), tool: "vault.unlock", rowCount: 0 },
  ];
  const view = accessView(totals, latest);

  test("reads come first, each kind by its latest event, then the rest", () => {
    expect(view.totals.map((row) => row.key)).toEqual([
      "personal.read.dashboard-page",
      "hrv_trend",
      "disclosure.hosted-model",
      "vault.unlock",
    ]);
  });

  test("totals are counted over every event, with grouped digits", () => {
    expect(view.totals[0]).toMatchObject({
      what: "Dashboard",
      who: "This app",
      group: "Read",
      events: "1,200",
      rows: "8,400",
    });
  });

  test("says how many of all events the list shows", () => {
    expect(view.shownOf).toBe("The latest 2 of 1,209 events.");
    expect(accessView([total("vault.unlock", 2, at(20, 9))], latest).shownOf).toBeNull();
  });

  test("an event keeps its own name, for anyone checking the chain", () => {
    expect(view.events[0]).toMatchObject({
      key: "1209",
      name: "personal.read.dashboard-page",
      what: "Dashboard",
      rows: "7",
    });
    expect(view.events[0]?.when).toContain("UTC");
  });

  test("five kinds are in sight and no kind is lost", () => {
    const names = Array.from({ length: 7 }, (_, index) => `digital-twin.part${index}`);
    const many = accessView(
      names.map((tool, index) => {
        const at = new Date(Date.UTC(2026, 11, 20, index));
        return { tool, events: 1, rows: 1, first: at, last: at };
      }),
      [],
    );
    expect(many.totals.map((row) => row.key)).toEqual(names.slice(2).reverse());
    expect(many.moreTotals.map((row) => row.key)).toEqual(names.slice(0, 2).reverse());
    expect(many.moreGroups).toBe("read");
  });

  test("the fold names each group it holds once, so a refusal is never hidden silently", () => {
    const at = new Date(Date.UTC(2026, 11, 20));
    const tools = [
      ...Array.from({ length: 5 }, (_, index) => `digital-twin.part${index}`),
      "vault.unlock",
      "vault.lock",
      "genome.report_refused",
      "thread.export",
    ];
    const view = accessView(
      tools.map((tool) => ({ tool, events: 1, rows: 0, first: at, last: at })),
      [],
    );
    expect(view.moreGroups).toBe("exported, lock, refused");
  });

  test("a wearable summary shows no row count: its number is of source decisions, 0 for a body scan alone", () => {
    const tool = wearableSourcesTool(["bodyloop"]);
    const shown = accessView(
      [total(tool, 3, at(20, 9), 0)],
      [{ seq: 9n, ts: at(20, 9), tool, rowCount: 0 }],
    );
    expect(shown.totals[0]).toMatchObject({ events: "3", rows: "\u2014" });
    expect(shown.events[0]?.rows).toBeNull();
    // A real count of 0 is still shown.
    const unlock = accessView([total("vault.unlock", 1, at(20, 9), 0)], []);
    expect(unlock.totals[0]?.rows).toBe("0");
  });

  test("nothing recorded gives an empty view", () => {
    expect(accessView([], [])).toEqual({
      totals: [],
      moreTotals: [],
      moreGroups: "",
      events: [],
      shownOf: null,
    });
  });
});

describe("what the record cannot show is said in words", () => {
  test("another program, a refused question, another sign-in, and completeness", () => {
    const text = [ACCESS_MAIN_LIMIT, ...ACCESS_LIMITS].join(" ");
    expect(text).toContain("another program on this computer");
    // A chat's wearable summary has a row (#464), unless the question was refused.
    expect(text).not.toMatch(/(is not|isn't) listed yet/);
    expect(text).toContain("refused before it starts");
    // Before the ledger (#345) a lookup that went out left only its own event.
    expect(text).toContain("Version 0.1.0 kept no list of what left this computer");
    expect(text).toContain("can't yet be proven complete");
    expect(text).toContain("under your sign-in");
    expect(text).toContain("a read of your data under another sign-in isn't");
  });
});
