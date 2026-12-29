import { describe, expect, test } from "bun:test";

import {
  type ConnectFacts,
  connectGroups,
  connectOffers,
  linkedNames,
  skipConnect,
  sourceAvailability,
} from "./connect-rows";
import { gbdSource } from "@/infrastructure/gbd-source";

const off = { configured: false, connected: false };

describe("connect rows", () => {
  test("each state gets its word and its real action", () => {
    const groups = connectGroups({
      oura: { configured: true, connected: true },
      whoop: { configured: true, connected: false },
      googleHealth: off,
      bodyloop: { configured: true, connected: false },
      arkEnabled: false,
    });
    const rows = groups.flatMap((group) =>
      group.rows.map((row) => [row.id, row.stateLabel, row.action?.href ?? null]),
    );
    expect(groups.map((group) => group.label)).toEqual([
      "Wearables",
      "Body scan",
      "Genome",
    ]);
    expect(rows).toEqual([
      ["oura", "Linked", null],
      ["whoop", "Not linked", "/api/whoop/authorize"],
      ["google-health", "Not set up", "/connectors?source=google-health"],
      ["bodyloop", "Not linked", "/customize/connectors"],
      ["ark", "Not set up", "/customize/connectors"],
    ]);
    expect(linkedNames(groups)).toEqual(["Oura"]);
  });

  test("WHOOP is spelled as on its card, and the starter prompt keeps its name", () => {
    const on = { configured: true, connected: true };
    const groups = connectGroups({
      oura: off,
      whoop: on,
      googleHealth: off,
      bodyloop: off,
      arkEnabled: false,
    });
    const whoop = groups[0]?.rows.find((row) => row.id === "whoop");
    expect(whoop?.name).toBe("WHOOP");
    expect(connectOffers(groups).linked).toEqual(["WHOOP"]);
    expect(linkedNames(groups)).toEqual(["Whoop"]);
  });

  test("nothing is linked when nothing is stored", () => {
    const groups = connectGroups({
      oura: off,
      whoop: off,
      googleHealth: off,
      bodyloop: off,
      arkEnabled: true,
    });
    expect(linkedNames(groups)).toEqual([]);
    expect(groups[2]?.rows[0]?.stateLabel).toBe("Turned on");
  });
});

describe("source availability", () => {
  test("personal mode turns the cohort tools off; empty indexes and GBD say why", () => {
    expect(
      sourceAvailability({
        dataMode: "personal",
        guidelineDocuments: 0,
        knowledgeDocuments: 5,
        gbd: "none",
        genomeChat: false,
        vcfChat: false,
        importedChat: false,
      }),
    ).toEqual({
      guidelines: { available: false, note: "Not indexed yet" },
      "opentwin-knowledge": { available: true, note: null },
      "cohort-records": { available: false, note: "Synthetic data mode only" },
      "cohort-analytics": { available: false, note: "Synthetic data mode only" },
      "wearable-analytics": { available: true, note: null },
      gbd: { available: false, note: "No figures imported yet" },
      "gbd-online": { available: false, note: "No remote server is asked" },
      "ark-genome": { available: false, note: "Needs Ark and local Carbon-X" },
      "vcf-variants": { available: false, note: "Personal mode and a local model only" },
      "imported-data": { available: false, note: "Personal mode and a local model only" },
    });
  });

  test("synthetic mode with indexes and GBD makes every source but the genome and imports usable", () => {
    const all = sourceAvailability({
      dataMode: "synthetic",
      guidelineDocuments: 12,
      knowledgeDocuments: 5,
      gbd: "remote",
      genomeChat: false,
      vcfChat: false,
      importedChat: false,
    });
    expect(
      Object.entries(all)
        .filter(([, item]) => !item.available)
        .map(([id]) => id),
    ).toEqual(["ark-genome", "vcf-variants", "imported-data"]);
  });

  test("the disease figures are usable in each case where chat uses them, and only then", () => {
    const usable = (facts: Parameters<typeof gbdSource>[0]) =>
      sourceAvailability({
        dataMode: facts.dataMode,
        guidelineDocuments: 0,
        knowledgeDocuments: 0,
        gbd: gbdSource(facts),
        genomeChat: false,
        vcfChat: false,
        importedChat: false,
      }).gbd.available;
    for (const dataMode of ["synthetic", "personal"] as const) {
      // Imported here: usable whether or not a remote server is set up.
      expect(usable({ imported: true, remoteConfigured: false, dataMode })).toBe(true);
      expect(usable({ imported: true, remoteConfigured: true, dataMode })).toBe(true);
      expect(usable({ imported: false, remoteConfigured: false, dataMode })).toBe(false);
    }
    // A remote server alone is asked in synthetic mode only.
    const remoteOnly = { imported: false, remoteConfigured: true } as const;
    expect(usable({ ...remoteOnly, dataMode: "synthetic" })).toBe(true);
    expect(usable({ ...remoteOnly, dataMode: "personal" })).toBe(false);
    expect(gbdSource({ ...remoteOnly, imported: true, dataMode: "synthetic" })).toBe(
      "imported",
    );
  });

  test("the genome and imported-data sources are usable when their policies allow chat", () => {
    const all = sourceAvailability({
      dataMode: "personal",
      guidelineDocuments: 0,
      knowledgeDocuments: 0,
      gbd: "none",
      genomeChat: true,
      vcfChat: true,
      importedChat: true,
    });
    expect(all["ark-genome"]).toEqual({ available: true, note: null });
    expect(all["vcf-variants"]).toEqual({ available: true, note: null });
    expect(all["imported-data"]).toEqual({ available: true, note: null });
  });

  test("an imported VCF with a local model needs no Ark or Carbon-X (#330)", () => {
    const all = sourceAvailability({
      dataMode: "personal",
      guidelineDocuments: 0,
      knowledgeDocuments: 0,
      gbd: "none",
      genomeChat: false,
      vcfChat: true,
      importedChat: true,
    });
    expect(all["ark-genome"]).toEqual({
      available: false,
      note: "Needs Ark and local Carbon-X",
    });
    expect(all["vcf-variants"]).toEqual({ available: true, note: null });
  });
});

describe("set up once: the Connect step offers only what is left", () => {
  const facts = (over: Partial<ConnectFacts> = {}): ConnectFacts => ({
    oura: { configured: true, connected: true },
    whoop: { configured: true, connected: false },
    googleHealth: { configured: false, connected: false },
    bodyloop: { configured: true, connected: true },
    arkEnabled: true,
    ...over,
  });

  test("linked sources are named on one line, not offered again", () => {
    const { groups, linked } = connectOffers(connectGroups(facts()));
    expect(linked).toEqual(["Oura", "BodyLoop", "Ark"]);
    expect(groups.flatMap((group) => group.rows.map((row) => row.id))).toEqual([
      "whoop",
      "google-health",
    ]);
  });

  test("in the Mac app a source this server cannot set up is left out", () => {
    const rows = connectGroups(facts(), { appMode: true }).flatMap((group) => group.rows);
    expect(rows.some((row) => row.state === "not-set-up")).toBe(false);
    expect(rows.map((row) => row.id)).not.toContain("google-health");
    expect(connectGroups(facts()).flatMap((group) => group.rows)).toHaveLength(5);
  });

  test("with nothing left to link, the step is skipped", () => {
    const allLinked = facts({ whoop: { configured: true, connected: true } });
    expect(skipConnect(connectGroups(allLinked, { appMode: true }))).toBe(true);
    expect(skipConnect(connectGroups(allLinked))).toBe(false);
    expect(skipConnect(connectGroups(facts(), { appMode: true }))).toBe(false);
  });
});
