import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { createThreadExportHandler } from "@/features/compare/thread-export-handler";
import { readConnectorSummaries } from "@/features/connectors/connector-summaries";
import { getGenomeReportResponse } from "@/features/digital-twin/genome-run";
import { createGoogleHealthCallbackHandler } from "@/features/google-health/oauth-handlers";
import { createOuraCallbackHandler } from "@/features/oura/oauth-handlers";
import { createCompactHandler } from "@/features/memory/compact-handler";
import { SYNTHETIC_THREAD } from "@/features/memory/fixtures";
import { loadYourData, postReviewResponse } from "@/features/personal-data/import-routes";
import { createSearchHandlers } from "@/features/search/search-handler";
import { createVitronicAvatarHandler } from "@/features/vitronic/avatar-handler";
import {
  getLatestVitronicSummary,
  getVitronicConnectionStatus,
  listSnapshotsForSubject,
  listVitronicSubjects,
  loadAvatarForSnapshot,
  type VitronicLocalReadPorts,
} from "@/features/vitronic/connection";
import { createVitronicSnapshotsHandler } from "@/features/vitronic/snapshots-handler";
import { createVitronicStatusGetHandler } from "@/features/vitronic/status-handler";
import { createVitronicSubjectsGetHandler } from "@/features/vitronic/subjects-handler";
import { createWearablesDetailHandler } from "@/features/wearables/detail-handler";
import { createWearablesSummaryHandler } from "@/features/wearables/summary-handler";
import {
  createWearableSyncHandler,
  type WearableSyncProvider,
} from "@/features/wearables/sync-handler";
import { createWhoopCallbackHandler } from "@/features/whoop/oauth-handlers";
import { createSubjectWhoopSummaryHandler } from "@/features/whoop/subject-handlers";
import { sealRecord } from "@/features/vault/vault-service";
import {
  disclosureAuditEvent,
  type RecordDisclosure,
} from "@/infrastructure/disclosure-ledger";
import { auditPersonalRead } from "@/infrastructure/personal-read-audit";
import { newDataKey, newKeyId, newRecoveryCode } from "@/infrastructure/vault-crypto";
import { vaultFilePath, writeVaultRecord } from "@/infrastructure/vault-file";
import {
  PERSONAL_DATA_LOCKED,
  PERSONAL_DATA_NOT_SET_UP,
  VAULT_COOKIE,
} from "@/infrastructure/vault-gate";
import { vaultSessions } from "@/infrastructure/vault-session";
import { TEST_KDF_COST } from "@/tests/support/vault-kdf-cost";
import { sealedCipher, sealJson } from "@/infrastructure/field-cipher";
import type { OAuthCookieJar } from "@/infrastructure/oauth-state";
import type { PersonalDataStore } from "@/infrastructure/personal-data-store";
import type { AppendInput } from "@/packages/audit/append";

/**
 * Every app/api route that reads personal data, and what it writes to the
 * audit chain (#143). Each `audited` entry calls the route's handler with
 * fakes (synthetic values only) and expects exactly the rows named, which is
 * one row per read for all of them but the wearables summary: that one reads
 * four sources and writes one row for Oura, Whoop and Google Health and one
 * in the BodyLoop reader. A wearable sync, from its route or the first sync
 * after an OAuth callback, writes one `personal.read.sync-<provider>` row counting the
 * metrics it stores (#223), before the snapshot is saved (#235).
 *
 * Pages are not API routes, so the pages that read wearable summaries have
 * their own list, `PERSONAL_READ_PAGES`, checked the same way.
 *
 * This list is kept by hand. A new route must be added here, as `audited`,
 * `elsewhere`, `exempt` (no personal data, or a write audited in its own
 * handler) or `open` (a known gap): the last test walks app/api and fails on
 * any route this list does not name.
 */

const ACTOR = "user_synthetic_1";
const APP_USER = "app-user-synthetic-1";
const SUBJECT_ID = "subj-synthetic-1";

type Recorder = Readonly<{
  rows: AppendInput[];
  /** "row" per audit row and "save" per stored sync snapshot, in order. */
  events: string[];
  append: (input: AppendInput) => Promise<{
    seq: bigint;
    hash: string;
    argsSha256: string;
    resultSha256: string;
  }>;
}>;

/** With `failing`, every append throws, as when the audit chain is down. */
const recorder = (failing = false): Recorder => {
  const rows: AppendInput[] = [];
  const events: string[] = [];
  return {
    rows,
    events,
    append: async (input) => {
      if (failing) throw new Error("audit down");
      rows.push(input);
      events.push("row");
      return {
        seq: 1n,
        hash: "h",
        argsSha256: "a".repeat(64),
        resultSha256: "b".repeat(64),
      };
    },
  };
};

const SUMMARY = {
  window: { startDate: "2026-01-01", endDate: "2026-01-04" },
  metrics: [],
  narrative: "Synthetic wearable context for 2026-01-01 to 2026-01-04.",
};

/** Personal mode: the readers open values sealed with the person's key (#141). */
const readCipher = sealedCipher({
  keyId: "0123456789abcdef",
  dataKey: Buffer.alloc(32, 8),
});

const snapshotRow = {
  id: "snap-synthetic-1",
  viatarId: 4,
  glbSha256: null,
  syncedAt: new Date("2026-01-01T00:00:00.000Z"),
  summary: sealJson(readCipher, "vitronic_snapshots", "summary", "snap-synthetic-1", {
    ...SUMMARY,
    metrics: [],
  }),
  markers: sealJson(readCipher, "vitronic_snapshots", "markers", "snap-synthetic-1", []),
  measures: sealJson(
    readCipher,
    "vitronic_snapshots",
    "measures",
    "snap-synthetic-1",
    [],
  ),
  presetName: "Default",
  subjectId: SUBJECT_ID,
};

/** The BodyLoop readers' own ports: a fake database and the recorder's append. */
const vitronicPorts = (record: Recorder): VitronicLocalReadPorts => ({
  append: record.append,
  cipher: async () => readCipher,
  database: () => ({
    vitronicSubject: {
      findFirst: async () => ({ probandId: 7 }),
      findMany: async () => [
        {
          id: SUBJECT_ID,
          label: readCipher.sealText("vitronic_subjects", "label", SUBJECT_ID, "Self"),
          source: "scanner",
          isSelf: true,
          probandId: 7,
          defaultViatarId: null,
        },
      ],
    },
    vitronicConnection: {
      findUnique: async () => ({ lastSyncAt: null, tlsFingerprintSha256: null }),
    },
    vitronicSnapshot: {
      findMany: async () => [snapshotRow],
      findFirst: async () => snapshotRow,
    },
  }),
});

/** What a fake sync read: synthetic metric keys, counted by the sync row before it is saved. */
const SYNC_METRICS = [
  { key: "synthetic.metric.a", value: 1 },
  { key: "synthetic.metric.b", value: 2 },
  { key: "synthetic.metric.c", value: 3 },
];
const syncedSummary = (record: Recorder) => async () => ({
  synced: { ...SUMMARY, metrics: SYNC_METRICS },
  save: async () => {
    record.events.push("save");
  },
});

const SYNTHETIC_STATE = "abcd1234";
const stateJar: OAuthCookieJar = {
  // State cookies only: no subject cookie, so a callback links the owner's own.
  get: (name) => (name.endsWith("_oauth_state") ? { value: SYNTHETIC_STATE } : undefined),
  set: () => undefined,
  delete: () => undefined,
};
const callbackRequest = (provider: string) =>
  new Request(
    `http://localhost/api/${provider}/callback?code=synthetic-code&state=${SYNTHETIC_STATE}`,
  );

const signedIn = {
  resolveActorId: async () => ACTOR,
  findAppUserId: async () => APP_USER,
};

const vitronicConfigured = () => ({ encryptionKey: "synthetic", dataDir: null });

const params = <T>(value: T) => ({ params: Promise.resolve(value) });

const emptyStore: PersonalDataStore = {
  list: async () => [],
  findBySha: async () => null,
  save: async () => {
    throw new Error("not used");
  },
  rename: async () => null,
  remove: async () => null,
};

/**
 * The disclosure ledger (#140) over the recorder: its paired audit row is
 * the row this table sees (the ledger row itself is tested in
 * tests/disclosures).
 */
const ledger =
  (record: Recorder): RecordDisclosure =>
  async (disclosure, paired) => {
    await record.append(paired ?? disclosureAuditEvent(disclosure));
    return { seq: 1n, auditSeq: 1n };
  };

/** The sync route for one provider, with a fake sync and the recorder's append. */
const syncRoute = (provider: WearableSyncProvider): Audited => ({
  kind: "audited",
  tools: ["disclosure.vendor-sync", `personal.read.sync-${provider}`],
  call: (record) =>
    createWearableSyncHandler({
      provider,
      isConfigured: () => true,
      ...signedIn,
      isConnected: async () => true,
      sync: syncedSummary(record),
      auditPersonalRead: auditPersonalRead(record.append),
      recordDisclosure: ledger(record),
      logError: () => undefined,
    })(new Request(`http://localhost/api/${provider}/sync`, { method: "POST" })),
});

/** Whether the callbacks' fake vault is open in this process (#142). */
let unlockedInProcess = true;

/** The OAuth callback writes no health data itself; its first sync does. */
const callbackDeps = (record: Recorder) => ({
  isConfigured: () => true,
  resolveActorId: signedIn.resolveActorId,
  ensureAppUser: async () => ({ id: APP_USER }),
  readCookies: () => stateJar,
  exchangeAndPersistCode: async () => undefined,
  syncForUser: syncedSummary(record),
  exchangeAndPersistSubjectCode: async () => undefined,
  syncForSubject: syncedSummary(record),
  auditPersonalRead: auditPersonalRead(record.append),
  recordDisclosure: ledger(record),
  mayReadPersonal: () => unlockedInProcess,
  appendAudit: record.append,
  logError: () => undefined,
  logWarn: () => undefined,
});

/**
 * The vault column (#142). A route without `whileLocked` sits behind the
 * unlock gate and must answer 423 while the person's data is locked; the
 * tests below call each one locked and fail on any other answer. Only a
 * route that reads nothing personal, or has its own reason, names
 * `whileLocked` with that reason.
 */
type VaultColumn = Readonly<{ whileLocked?: string }>;

type Audited = VaultColumn &
  Readonly<{
    kind: "audited";
    /** The audit rows one call writes, in order. */
    tools: readonly string[];
    call: (record: Recorder) => Promise<unknown>;
  }>;

type Entry = VaultColumn &
  (
    | Audited
    /** Audited by code this test cannot call with fakes; `why` says where. */
    | Readonly<{ kind: "elsewhere"; why: string }>
    /** Reads no personal data, or only writes (each write is audited where it happens). */
    | Readonly<{ kind: "exempt"; why: string }>
    /** Reads personal data without a row of its own yet: a known gap, not a pass. */
    | Readonly<{ kind: "open"; why: string }>
  );

const WRITE = "a write; its handler or reader audits it, nothing personal is read back";
const NOT_PERSONAL = "shipped assets or settings, no personal data";
const OAUTH = "OAuth or disconnect; no health data is read";
const CONNECTION_ONLY =
  "connection row only (linked at, last sync), never a snapshot; nothing to audit";

/** Reasons a route answers while the data is locked (#142). */
const OPEN_NOT_PERSONAL = "reads nothing personal";
const OPEN_OWN_SWITCHES = "reads only the person's own feature switches";
const OPEN_CONNECTION = "says only whether a service is linked";
const OPEN_OAUTH = "starts or ends a link; stores or removes tokens only";
const OPEN_CALLBACK =
  "the provider's redirect carries no SameSite=Strict cookie; the code is exchanged, tokens stored and the first sync run only while the vault is open in this process (tested below)";
const OPEN_VAULT = "the unlock routes themselves";

/** Route path and method → what it writes to the audit chain. */
const PERSONAL_READ_ROUTES: Readonly<Record<string, Entry>> = {
  "GET /api/wearables/summary": {
    kind: "audited",
    tools: [
      "vitronic.wearables.summary",
      "personal.read.wearables-summary",
      "wearable.sources.oura+google_health+bodyloop",
    ],
    call: (record) =>
      createWearablesSummaryHandler({
        ...signedIn,
        getLatestOuraSummary: async () => SUMMARY,
        getLatestWhoopSummary: async () => null,
        getLatestGoogleHealthSummary: async () => SUMMARY,
        getLatestVitronicSummary: (userId, opts) =>
          getLatestVitronicSummary(userId, { ...opts, ports: vitronicPorts(record) }),
        auditPersonalRead: auditPersonalRead(record.append),
        appendAudit: record.append,
      })(),
  },
  "GET /api/wearables/detail": {
    kind: "audited",
    tools: ["personal.read.wearables-detail"],
    call: (record) =>
      createWearablesDetailHandler({
        ...signedIn,
        getLatestBundle: async () => ({ resourceType: "Bundle", type: "collection" }),
        auditPersonalRead: auditPersonalRead(record.append),
      })(
        new Request(
          "http://localhost/api/wearables/detail?source=oura&start=2026-01-01&end=2026-01-04",
        ),
      ),
  },
  "GET /api/genome/report": {
    kind: "audited",
    tools: ["personal.read.genome-report"],
    call: (record) =>
      getGenomeReportResponse({
        resolveActorId: signedIn.resolveActorId,
        permit: () => ({ ok: true }),
        assumeBuild: () => null,
        latest: async () => null,
        audit: record.append,
        sessionId: () => "session-1",
      }),
  },
  "GET /api/vitronic/status": {
    kind: "audited",
    tools: ["vitronic.connection.status"],
    call: (record) =>
      createVitronicStatusGetHandler({
        ...signedIn,
        vitronicEnv: vitronicConfigured,
        getVitronicConnectionStatus: (userId) =>
          getVitronicConnectionStatus(userId, { ports: vitronicPorts(record) }),
      })(),
  },
  "GET /api/vitronic/subjects": {
    kind: "audited",
    tools: ["vitronic.subjects.list"],
    call: (record) =>
      createVitronicSubjectsGetHandler({
        ...signedIn,
        vitronicEnv: vitronicConfigured,
        listVitronicSubjects: (userId) =>
          listVitronicSubjects(userId, { ports: vitronicPorts(record) }),
        createVitronicSubject: async () => {
          throw new Error("not used");
        },
      })(),
  },
  "GET /api/vitronic/subjects/[subjectId]/snapshots": {
    kind: "audited",
    tools: ["vitronic.snapshots.list"],
    call: (record) =>
      createVitronicSnapshotsHandler({
        ...signedIn,
        vitronicEnv: vitronicConfigured,
        listSnapshotsForSubject: (userId, subjectId, opts) =>
          listSnapshotsForSubject(userId, subjectId, {
            ...opts,
            ports: vitronicPorts(record),
          }),
      })(new Request("http://localhost/"), params({ subjectId: SUBJECT_ID })),
  },
  "GET /api/vitronic/subjects/[subjectId]/scans": {
    kind: "elsewhere",
    why: "listScansForSubject writes vitronic.scans; it asks the scanner too, so it takes no fakes (checked in its source below)",
  },
  "GET /api/vitronic/avatar/[snapshotId]": {
    kind: "audited",
    tools: ["vitronic.avatar"],
    call: (record) =>
      createVitronicAvatarHandler({
        ...signedIn,
        loadAvatarForSnapshot: (userId, snapshotId, actor) =>
          loadAvatarForSnapshot(userId, snapshotId, actor, {
            ports: vitronicPorts(record),
          }),
      })(new Request("http://localhost/"), params({ snapshotId: "snap-synthetic-1" })),
  },
  "GET /api/ark/status": {
    kind: "elsewhere",
    why: "packages/ark-adapter writes one row per Ark call (status, data list, data paths); its own tests cover that",
  },
  "GET /api/ark/audit": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: "lists the person's own ark.* and genome.* audit rows: tool, time, hash prefix; no health data",
  },
  "GET /api/app/links": {
    kind: "exempt",
    why: "the Mac app's list of linked services: connection rows only (source, linked at), never a token or snapshot",
  },
  "POST /api/app/links": { kind: "exempt", why: WRITE },
  "POST /api/app/readings": { kind: "exempt", why: WRITE },
  "POST /api/genome/run": { kind: "exempt", why: WRITE },
  "POST /api/personal-data/review": {
    kind: "audited",
    tools: ["personal-data.review"],
    call: (record) =>
      postReviewResponse(
        new Request("http://localhost/api/personal-data/review", {
          method: "POST",
          body: new FormData(),
        }),
        {
          resolveActorId: signedIn.resolveActorId,
          permit: () => true,
          findUserId: signedIn.findAppUserId,
          store: emptyStore,
          audit: record.append,
          sessionId: () => "session-1",
        },
      ),
  },
  "POST /api/personal-data/datasets": { kind: "exempt", why: WRITE },
  "PATCH /api/personal-data/datasets/[id]": { kind: "exempt", why: WRITE },
  "DELETE /api/personal-data/datasets/[id]": { kind: "exempt", why: WRITE },
  "GET /api/search": {
    kind: "audited",
    tools: ["search.threads"],
    call: (record) =>
      createSearchHandlers({
        resolveActorId: signedIn.resolveActorId,
        findAppUserId: signedIn.findAppUserId,
        searchThreads: async () => ({ items: [], semantic: false }),
        indexPending: async () => ({ indexed: 0, pending: 0, embedding: true }),
        docs: { listPages: async () => [], readText: async () => null },
        audit: record.append,
        logError: () => undefined,
      }).GET(new Request("http://localhost/api/search?q=sleep&tab=threads")),
  },
  "POST /api/search": {
    kind: "exempt",
    why: "embeds new thread text for search on this machine; nothing goes back out",
  },
  "GET /api/threads/[threadId]/export": {
    kind: "audited",
    tools: ["thread.export"],
    call: (record) =>
      createThreadExportHandler({
        loadOwnedThread: async () => ({ title: "Synthetic thread", turns: [] }),
        actorId: signedIn.resolveActorId,
        recipientIsLocal: () => true,
        appendAudit: record.append,
        recordDisclosure: ledger(record),
        freeTextChecker: () => async () => ({ matches: [] }),
        dataMode: () => "personal",
        today: () => "2026-10-28",
      })("thread-synthetic-1", "markdown", "confirmed"),
  },
  "DELETE /api/threads/[threadId]": { kind: "exempt", why: WRITE },
  "POST /api/digital-twin/recap/pictures": {
    kind: "exempt",
    why: "writes the ledger entry of a Twin Recap picture (recap-record.test.ts); reads nothing",
  },
  "POST /api/memory/compact": {
    kind: "audited",
    tools: ["memory.note.draft"],
    call: (record) =>
      createCompactHandler({
        resolveActorId: signedIn.resolveActorId,
        loadOwnedThread: async () => SYNTHETIC_THREAD,
        threadIsLocal: async () => false,
        turn: () => ({
          mode: "personal",
          provider: "ollama",
          exoscalePersonalData: "off",
          chatIsLocal: true,
        }),
        draftModel: async () => ({
          modelId: "qwen3:4b",
          generate: async () => '{"topics": [], "open_questions": []}',
        }),
        providerEvent: () => null,
        appendAudit: record.append,
        logError: () => undefined,
      })(
        new Request("http://localhost/api/memory/compact", {
          method: "POST",
          body: JSON.stringify({ threadId: SYNTHETIC_THREAD.id }),
        }),
      ),
  },
  "POST /api/memory/notes": {
    kind: "exempt",
    why: "a write of what the person confirmed; its handler writes memory.note.write",
  },
  "POST /api/chat": {
    kind: "elsewhere",
    why: "tool reads are audited per call, BodyLoop context writes vitronic.chat.summary, and a turn with any summary writes wearable.sources.<sources> before the model is called (features/chat/start-answer.test.ts, chat-route-data-mode.test.ts); a turn refused before it starts has read the summary and writes none, and no model got it",
  },
  "POST /api/chat/stop": {
    kind: "exempt",
    why: "reads whose turn it is and ends a running answer; the answer's own stream writes chat.stop",
  },
  "POST /api/chat/incognito": {
    kind: "elsewhere",
    why: "the same wearable context as /api/chat, through the same start, with the same row (features/chat/incognito-chat.test.ts) and the same gap for a refused turn",
  },
  "GET /api/chat/suggestions": {
    kind: "elsewhere",
    why: "the coverage and wearable_coverage tools it runs write their rows, like any chat tool call",
  },
  "POST /api/onboarding/starters": {
    kind: "exempt",
    why: "linked source names only; a send to a hosted model is audited as provider.personal_data_sent",
  },
  "GET /api/biomarkers/cohort": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: "synthetic Demo cohort only (its handler still writes biomarkers.cohort.list)",
  },
  "GET /api/biomarkers/cohort/[subjectRef]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: "synthetic Demo cohort only (its handler still writes biomarkers.cohort.values)",
  },
  "GET /api/oura/status": {
    whileLocked: OPEN_CONNECTION,
    kind: "exempt",
    why: CONNECTION_ONLY,
  },
  "GET /api/whoop/status": {
    whileLocked: OPEN_CONNECTION,
    kind: "exempt",
    why: CONNECTION_ONLY,
  },
  "GET /api/google-health/status": {
    whileLocked: OPEN_CONNECTION,
    kind: "exempt",
    why: CONNECTION_ONLY,
  },
  "GET /api/oura/authorize": { whileLocked: OPEN_OAUTH, kind: "exempt", why: OAUTH },
  "GET /api/oura/callback": {
    whileLocked: OPEN_CALLBACK,
    kind: "audited",
    tools: [
      "disclosure.vendor-auth",
      "disclosure.vendor-sync",
      "personal.read.sync-oura",
    ],
    call: (record) =>
      createOuraCallbackHandler({
        ouraEnv: () => ({ configured: true }),
        resolveActorId: signedIn.resolveActorId,
        ensureAppUser: async () => ({ id: APP_USER }),
        readCookies: () => stateJar,
        createTokenHandlerFromCode: async () => ({
          lastTokens: () => ({
            access_token: "synthetic-access",
            refresh_token: "synthetic-refresh",
            expires_in: 3600,
          }),
        }),
        persistOuraTokens: async () => undefined,
        syncOuraForUser: syncedSummary(record),
        auditPersonalRead: auditPersonalRead(record.append),
        recordDisclosure: ledger(record),
        mayReadPersonal: () => unlockedInProcess,
        appendAudit: record.append,
        logError: () => undefined,
        logWarn: () => undefined,
      })(callbackRequest("oura")),
  },
  "DELETE /api/oura/disconnect": { whileLocked: OPEN_OAUTH, kind: "exempt", why: OAUTH },
  "POST /api/oura/sync": syncRoute("oura"),
  "GET /api/whoop/authorize": { whileLocked: OPEN_OAUTH, kind: "exempt", why: OAUTH },
  "GET /api/whoop/callback": {
    whileLocked: OPEN_CALLBACK,
    kind: "audited",
    tools: [
      "disclosure.vendor-auth",
      "disclosure.vendor-sync",
      "personal.read.sync-whoop",
    ],
    call: (record) =>
      createWhoopCallbackHandler(callbackDeps(record))(callbackRequest("whoop")),
  },
  "DELETE /api/whoop/disconnect": { whileLocked: OPEN_OAUTH, kind: "exempt", why: OAUTH },
  "POST /api/whoop/sync": syncRoute("whoop"),
  // Whoop of a scan subject who is not Self: kept apart from the owner's.
  "GET /api/vitronic/subjects/[subjectId]/whoop": {
    kind: "exempt",
    why: CONNECTION_ONLY,
  },
  "DELETE /api/vitronic/subjects/[subjectId]/whoop": { kind: "exempt", why: OAUTH },
  "POST /api/vitronic/subjects/[subjectId]/whoop/sync": syncRoute("whoop"),
  "GET /api/vitronic/subjects/[subjectId]/whoop/summary": {
    kind: "audited",
    tools: ["personal.read.subject-whoop-summary"],
    call: (record) =>
      createSubjectWhoopSummaryHandler({
        ...signedIn,
        requireOtherSubject: async () => undefined,
        getLatestSummary: async () => null,
        auditPersonalRead: auditPersonalRead(record.append),
        logError: () => undefined,
      })(new Request("http://localhost/"), params({ subjectId: SUBJECT_ID })),
  },
  "GET /api/google-health/authorize": {
    whileLocked: OPEN_OAUTH,
    kind: "exempt",
    why: OAUTH,
  },
  "GET /api/google-health/callback": {
    whileLocked: OPEN_CALLBACK,
    kind: "audited",
    tools: [
      "disclosure.vendor-auth",
      "disclosure.vendor-sync",
      "personal.read.sync-google-health",
    ],
    call: (record) =>
      createGoogleHealthCallbackHandler(callbackDeps(record))(
        callbackRequest("google-health"),
      ),
  },
  "DELETE /api/google-health/disconnect": {
    whileLocked: OPEN_OAUTH,
    kind: "exempt",
    why: OAUTH,
  },
  "POST /api/google-health/sync": syncRoute("google-health"),
  "POST /api/vitronic/connect": { kind: "exempt", why: WRITE },
  "POST /api/vitronic/sync": { kind: "exempt", why: WRITE },
  "POST /api/vitronic/subjects": { kind: "exempt", why: WRITE },
  "PUT /api/vitronic/subjects/[subjectId]/default": { kind: "exempt", why: WRITE },
  "DELETE /api/vitronic/subjects/[subjectId]/scans/[viatarId]": {
    kind: "exempt",
    why: WRITE,
  },
  "POST /api/vitronic/subjects/[subjectId]/files": { kind: "exempt", why: WRITE },
  "POST /api/vitronic/subjects/[subjectId]/import": { kind: "exempt", why: WRITE },
  "POST /api/vitronic/subjects/[subjectId]/sync": { kind: "exempt", why: WRITE },
  "POST /api/vitronic/upload/[connectionId]": {
    kind: "exempt",
    why: "a scanner's upload, checked against its own secret; it stores nothing yet (the shape is pending)",
    whileLocked:
      "called by the scanner, not the browser; while locked it opens no secret, answers 423 and writes a vault.locked.skip row (#341)",
  },
  "GET /api/maps/[...path]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: "the offline street map's files: an OpenStreetMap city extract, fonts and icons, the same for everyone",
  },
  "GET /api/anatomy/status": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/anatomy/atlas/[atlasId]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/anatomy/effects/[effectId]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/anatomy/demo/[bodyId]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/anatomy/rigged/[bodyId]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/anatomy/fitted/[fittedId]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/anatomy/skeleton/[frame]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/anatomy/reference": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/scans/[id]/[...file]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/anatomy/brain/[atlasId]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/anatomy/nerves/[atlasId]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/motion/status": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/motion/clip/[clipId]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/motion/days/[subjectRef]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: "synthetic Demo cohort only (its handler still writes motion.days)",
  },
  "GET /api/digital-twin/days/[subjectRef]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: "synthetic Demo cohort only (its handler still writes digital-twin.day.list)",
  },
  "GET /api/digital-twin/day/[subjectRef]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: "synthetic Demo cohort only (its handler still writes digital-twin.day)",
  },
  "GET /api/digital-twin/period/[subjectRef]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: "synthetic Demo cohort only (its handler still writes digital-twin.period)",
  },
  "GET /api/digital-twin/day": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: "the illustrative mock day from a fixture; no subject is read",
  },
  "GET /api/activity": {
    kind: "exempt",
    why: "the viewer's long jobs (docs/activity.md): fixed labels and skill names, times and app paths, no question, answer or value",
    whileLocked: "answers no jobs while locked without counting as use",
  },
  "GET /api/activity/events": {
    kind: "exempt",
    why: "the same jobs as a Server-Sent Events feed (docs/activity.md)",
    whileLocked: "says locked and ends while locked, without counting as use",
  },
  "GET /api/tasks/notice": {
    kind: "exempt",
    why: "counts unseen scheduled runs (#54): skill names and thread ids, no question or answer",
    whileLocked: "answers zero while locked without counting as use",
  },
  "GET /api/vault/status": { kind: "exempt", why: NOT_PERSONAL, whileLocked: OPEN_VAULT },
  "POST /api/vault/setup": { kind: "exempt", why: NOT_PERSONAL, whileLocked: OPEN_VAULT },
  "POST /api/vault/unlock": {
    kind: "exempt",
    why: NOT_PERSONAL,
    whileLocked: OPEN_VAULT,
  },
  "POST /api/vault/recover": {
    kind: "exempt",
    why: NOT_PERSONAL,
    whileLocked: OPEN_VAULT,
  },
  "POST /api/vault/lock": { kind: "exempt", why: NOT_PERSONAL, whileLocked: OPEN_VAULT },
  "GET /api/vault/unlockers": {
    kind: "exempt",
    why: "names of the unlock methods, no personal data",
    whileLocked: OPEN_VAULT,
  },
  "POST /api/vault/unlockers": {
    kind: "exempt",
    why: NOT_PERSONAL,
    whileLocked: OPEN_VAULT,
  },
  "POST /api/vault/unlockers/begin": {
    kind: "exempt",
    why: NOT_PERSONAL,
    whileLocked: OPEN_VAULT,
  },
  "DELETE /api/vault/unlockers/[id]": {
    kind: "exempt",
    why: NOT_PERSONAL,
    whileLocked: OPEN_VAULT,
  },
  "POST /api/vault/unlock/passkey": {
    kind: "exempt",
    why: NOT_PERSONAL,
    whileLocked: OPEN_VAULT,
  },
  "POST /api/vault/unlock/passkey/begin": {
    kind: "exempt",
    why: NOT_PERSONAL,
    whileLocked: OPEN_VAULT,
  },
  "POST /api/vault/unlock/device": {
    kind: "exempt",
    why: NOT_PERSONAL,
    whileLocked: OPEN_VAULT,
  },
  "POST /api/vault/unlock/device/begin": {
    kind: "exempt",
    why: NOT_PERSONAL,
    whileLocked: OPEN_VAULT,
  },
  "GET /api/gbd/status": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/voice/status": {
    whileLocked: OPEN_OWN_SWITCHES,
    kind: "exempt",
    why: "says whether the speech sidecar answers and the person's own Voice switch is on; no health data",
  },
  "POST /api/voice/transcribe": {
    kind: "exempt",
    why: "passes a recording to the speech sidecar on this machine and returns its text; reads only the person's own feature switches, no health data, and keeps nothing",
  },
  "POST /api/voice/speak": {
    kind: "exempt",
    why: "passes text to the speech sidecar on this machine and returns the audio; reads only the person's own feature switches, no health data, and keeps nothing",
  },
  "POST /api/gbd/imports": {
    kind: "exempt",
    why: "imports a GBD Results Tool file: population estimates, no personal data; its handler audits it (#426)",
  },
  "DELETE /api/gbd/imports/[sha256]": {
    kind: "exempt",
    why: "deletes an imported GBD file: population estimates, no personal data; its handler audits it (#426)",
  },
  "POST /api/synthea/jobs": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: "runs Synthea on closed options; every record it makes is synthetic",
  },
  "GET /api/synthea/jobs/[id]": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
  "GET /api/synthea/jobs/[id]/download": {
    whileLocked: OPEN_NOT_PERSONAL,
    kind: "exempt",
    why: NOT_PERSONAL,
  },
};

/** A direct call to a wearable summary reader, outside the audited reader. */
const SUMMARY_READ_CALL = /getLatest(Oura|Whoop|GoogleHealth|Vitronic)Summary\(/;

type PageEntry = Audited &
  Readonly<{
    /** The page file, from the repo root. */
    file: string;
    /** The audited reader the page must call; it must not read summaries itself. */
    reader: string;
    /** The shared file in which that reader makes the audited read, if it is not the page. */
    through?: string;
  }>;

/** Reads the wearables for the Dashboard and Today, each under its own row. */
const WEARABLES_LOADER = "app/(shell)/wearables-for-page.ts";

/** Pages (not API routes) that read wearable summaries → their audit rows. */
const PERSONAL_READ_PAGES: Readonly<Record<string, PageEntry>> = {
  "/dashboard": {
    kind: "audited",
    file: "app/(shell)/dashboard/page.tsx",
    reader: "loadWearablesForPage(",
    through: WEARABLES_LOADER,
    tools: ["personal.read.dashboard-page"],
    call: (record) =>
      readConnectorSummaries(
        {
          isPersonalMode: () => true,
          getLatestOuraSummary: async () => SUMMARY,
          getLatestWhoopSummary: async () => null,
          getLatestGoogleHealthSummary: async () => null,
          auditPersonalRead: auditPersonalRead(record.append),
        },
        ACTOR,
        APP_USER,
        "dashboard-page",
      ),
  },
  "/today": {
    kind: "audited",
    file: "app/(shell)/today/page.tsx",
    reader: "loadWearablesForPage(",
    through: WEARABLES_LOADER,
    tools: ["personal.read.today-page"],
    call: (record) =>
      readConnectorSummaries(
        {
          isPersonalMode: () => true,
          getLatestOuraSummary: async () => SUMMARY,
          getLatestWhoopSummary: async () => null,
          getLatestGoogleHealthSummary: async () => null,
          auditPersonalRead: auditPersonalRead(record.append),
        },
        ACTOR,
        APP_USER,
        "today-page",
      ),
  },
  "/health": {
    kind: "audited",
    file: "app/(shell)/health/page.tsx",
    reader: "loadWearablesForPage(",
    through: WEARABLES_LOADER,
    tools: ["personal.read.health-page"],
    call: (record) =>
      readConnectorSummaries(
        {
          isPersonalMode: () => true,
          getLatestOuraSummary: async () => SUMMARY,
          getLatestWhoopSummary: async () => null,
          getLatestGoogleHealthSummary: async () => null,
          auditPersonalRead: auditPersonalRead(record.append),
        },
        ACTOR,
        APP_USER,
        "health-page",
      ),
  },
  "/customize/connectors": {
    kind: "audited",
    file: "app/(shell)/customize/connectors/page.tsx",
    reader: "readConnectorSummaries(",
    tools: ["personal.read.connectors-page"],
    call: (record) =>
      readConnectorSummaries(
        {
          isPersonalMode: () => true,
          getLatestOuraSummary: async () => SUMMARY,
          getLatestWhoopSummary: async () => null,
          getLatestGoogleHealthSummary: async () => SUMMARY,
          auditPersonalRead: auditPersonalRead(record.append),
        },
        ACTOR,
        APP_USER,
      ),
  },
};

const originalEnv = { ...process.env };

/** A throwaway state directory for the vault file; removed after the run. */
const STATE_DIR = mkdtempSync(join(tmpdir(), "twinllm-vault-test-"));

beforeAll(async () => {
  // getVitronicConnectionStatus reads the BodyLoop config; synthetic values only.
  Object.assign(process.env, {
    LOCAL_MVP: "true",
    AUTH_DISABLED: "true",
    LLM_PROVIDER: "ollama",
    DATA_MODE: "personal",
    DATABASE_URL: "postgresql://synthetic@localhost:1/none",
    VITRONIC_TOKEN_ENCRYPTION_KEY: "0".repeat(64),
    TWINLLM_STATE_DIR: STATE_DIR,
    LOCAL_USER_ID: "local-synthetic",
  });
  const { resetServerEnvCacheForTests } = await import("@/infrastructure/env");
  resetServerEnvCacheForTests();
});

afterAll(async () => {
  rmSync(STATE_DIR, { recursive: true, force: true });
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) Reflect.deleteProperty(process.env, key);
  }
  Object.assign(process.env, originalEnv);
  const { resetServerEnvCacheForTests } = await import("@/infrastructure/env");
  resetServerEnvCacheForTests();
});

const audited = Object.entries(PERSONAL_READ_ROUTES).filter(
  (entry): entry is [string, Audited] => entry[1].kind === "audited",
);

describe("every personal read route writes its audit rows", () => {
  for (const [route, entry] of audited) {
    test(route, async () => {
      const record = recorder();
      await entry.call(record);
      expect(record.rows.map((row) => row.tool)).toEqual([...entry.tools]);
      expect(
        record.rows.every((row) => row.actor === ACTOR || row.actor === APP_USER),
      ).toBe(true);
      expect(JSON.stringify(record.rows)).not.toContain(SUMMARY.narrative);
    });
  }

  for (const [page, entry] of Object.entries(PERSONAL_READ_PAGES)) {
    test(`page ${page}`, async () => {
      const record = recorder();
      await entry.call(record);
      expect(record.rows.map((row) => row.tool)).toEqual([...entry.tools]);
      expect(record.rows.map((row) => row.actor)).toEqual([ACTOR]);
      expect(JSON.stringify(record.rows)).not.toContain(SUMMARY.narrative);
    });

    test(`page ${page} reads its summaries through the audited reader`, () => {
      const source = readFileSync(join(import.meta.dir, "../..", entry.file), "utf8");
      expect(source).toContain(entry.reader);
      expect(source).not.toMatch(SUMMARY_READ_CALL);
      // The page names its own audit row; the shared file makes the read.
      if (entry.through === undefined) return;
      const row = entry.tools[0]!.replace("personal.read.", "");
      expect(source).toContain(`"${row}"`);
      const shared = readFileSync(join(import.meta.dir, "../..", entry.through), "utf8");
      // It hands the page's own name on, so no view is written down as another page's.
      expect(shared).toMatch(/readConnectorSummaries\([^()]*,\s*purpose,?\s*\)/);
      expect(shared).not.toMatch(SUMMARY_READ_CALL);
    });
  }

  test("every sync row counts the metrics written, never a value", async () => {
    const syncs = audited.filter(([, entry]) =>
      entry.tools.some((tool) => tool.startsWith("personal.read.sync-")),
    );
    expect(syncs.map(([route]) => route).sort()).toEqual([
      "GET /api/google-health/callback",
      "GET /api/oura/callback",
      "GET /api/whoop/callback",
      "POST /api/google-health/sync",
      "POST /api/oura/sync",
      "POST /api/vitronic/subjects/[subjectId]/whoop/sync",
      "POST /api/whoop/sync",
    ]);
    for (const [, entry] of syncs) {
      const record = recorder();
      await entry.call(record);
      const reads = record.rows.filter((row) => row.tool.startsWith("personal.read."));
      expect(reads.map((row) => row.rowCount)).toEqual([SYNC_METRICS.length]);
      expect(JSON.stringify(record.rows)).not.toContain("synthetic.metric");
      // The disclosure rows (#140) come before the fetch; the read row before the save.
      expect(record.events.slice(-2)).toEqual(["row", "save"]);
    }
  });

  test("a sync whose row cannot be written stores no snapshot (#235)", async () => {
    const syncs = audited.filter(([, entry]) =>
      entry.tools.some((tool) => tool.startsWith("personal.read.sync-")),
    );
    expect(syncs.length).toBe(7);
    for (const [route, entry] of syncs) {
      const record = recorder(true);
      await entry.call(record);
      expect([route, record.rows, record.events]).toEqual([route, [], []]);
    }
  });

  test("the Data page's dataset list writes one row", async () => {
    const record = recorder();
    await loadYourData({
      resolveActorId: signedIn.resolveActorId,
      permit: () => true,
      findUserId: signedIn.findAppUserId,
      store: emptyStore,
      audit: record.append,
      sessionId: () => "session-1",
      listSubjects: async () => [],
    });
    expect(record.rows.map((row) => row.tool)).toEqual(["personal-data.list"]);
  });

  test("the BodyLoop snapshot list is audited under the signed-in actor", async () => {
    const record = recorder();
    const entry =
      PERSONAL_READ_ROUTES["GET /api/vitronic/subjects/[subjectId]/snapshots"];
    if (entry?.kind !== "audited") throw new Error("snapshots must be audited");
    await entry.call(record);
    expect(record.rows.map((row) => row.actor)).toEqual([ACTOR]);
  });

  test("the scans reader writes vitronic.scans (it cannot take fakes yet)", () => {
    const source = readFileSync(
      join(import.meta.dir, "../../features/vitronic/connection.ts"),
      "utf8",
    );
    const start = source.indexOf("export const listScansForSubject");
    const end = source.indexOf("export const", start + 1);
    expect(source.slice(start, end)).toContain("tool: VITRONIC_SCANS_AUDIT_TOOL");
  });
});

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

const apiRoutes = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return apiRoutes(path);
    if (item.name !== "route.ts") return [];
    const source = readFileSync(path, "utf8");
    const route = `/${relative(join(import.meta.dir, "../.."), dir)
      .split(sep)
      .join("/")}`.replace(/^\/app/, "");
    // `export const GET =`, `export async function GET`, `export const { GET, POST } =`.
    return METHODS.filter((method) =>
      new RegExp(
        `export (const|(async )?function) ${method}\\b|export const \\{[^}]*\\b${method}\\b`,
      ).test(source),
    ).map((method) => `${method} ${route}`);
  });

const pagesReadingSummaries = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return pagesReadingSummaries(path);
    if (item.name !== "page.tsx" && item.name !== "layout.tsx") return [];
    const source = readFileSync(path, "utf8");
    if (
      !/getLatest(Oura|Whoop|GoogleHealth|Vitronic)Summary|readConnectorSummaries|loadWearablesForPage/.test(
        source,
      )
    ) {
      return [];
    }
    return [
      relative(join(import.meta.dir, "../.."), path)
        .split(sep)
        .join("/"),
    ];
  });

describe("the list is complete", () => {
  test("every page that reads wearable summaries is listed above", () => {
    const found = pagesReadingSummaries(join(import.meta.dir, "../../app")).sort();
    expect(found).toEqual(
      Object.values(PERSONAL_READ_PAGES)
        .map((entry) => entry.file)
        .sort(),
    );
  });

  test("every app/api route and method is listed above", () => {
    const found = apiRoutes(join(import.meta.dir, "../../app/api")).sort();
    expect(found).toEqual(Object.keys(PERSONAL_READ_ROUTES).sort());
  });
});

/**
 * The actor the gate sees: LOCAL_USER_ID above, unless another test file in
 * the same run replaced the auth module, so it is asked rather than assumed.
 */
let LOCAL_ACTOR = "local-synthetic";
beforeAll(async () => {
  const { resolveActorId } = await import("@/infrastructure/auth-actor");
  LOCAL_ACTOR = (await resolveActorId()) ?? LOCAL_ACTOR;
});

/** Values for every dynamic segment the listed routes use. */
const ROUTE_PARAMS = {
  subjectId: SUBJECT_ID,
  snapshotId: "snap-synthetic-1",
  id: "dataset-synthetic-1",
  threadId: "thread-synthetic-1",
};

type RouteHandler = (request: Request, context: unknown) => Promise<Response>;

/** The exported handler for `METHOD /api/...`, loaded from its route file. */
const routeHandler = async (route: string): Promise<RouteHandler> => {
  const [method, path] = route.split(" ");
  const loaded: Readonly<Record<string, unknown>> = await import(
    join(import.meta.dir, "../../app", path ?? "", "route.ts")
  );
  const handler = loaded[method ?? ""];
  if (typeof handler !== "function") throw new Error(`${route} exports no handler`);
  return handler as RouteHandler;
};

const call = async (route: string, cookie: string | null) => {
  const [method, path] = route.split(" ");
  const handler = await routeHandler(route);
  const response = await handler(
    new Request(`http://localhost${path ?? ""}?q=synthetic&tab=threads`, {
      method,
      // A server request always names its host; the GBD upload checks it (#434).
      headers: {
        host: "localhost",
        ...(cookie === null ? {} : { cookie: `${VAULT_COOKIE}=${cookie}` }),
      },
    }),
    { params: Promise.resolve(ROUTE_PARAMS) },
  );
  const body: unknown = await response.json().catch(() => null);
  const code =
    typeof body === "object" && body !== null ? Reflect.get(body, "code") : null;
  return [route, response.status, code] as const;
};

const gatedRoutes = Object.entries(PERSONAL_READ_ROUTES)
  .filter(([, entry]) => entry.whileLocked === undefined)
  .map(([route]) => route)
  .sort();

describe("locked personal data (#142)", () => {
  test("every route that reads personal data is behind the gate", () => {
    const readers = Object.entries(PERSONAL_READ_ROUTES).filter(
      ([, entry]) => entry.kind !== "exempt",
    );
    expect(
      readers
        .filter(([, entry]) => entry.whileLocked !== undefined)
        .map(([route, entry]) => [route, entry.whileLocked]),
    ).toEqual([
      ["GET /api/oura/callback", OPEN_CALLBACK],
      ["GET /api/whoop/callback", OPEN_CALLBACK],
      ["GET /api/google-health/callback", OPEN_CALLBACK],
    ]);
  });

  test("with no passphrase set, every gated route answers 423 and asks for one", async () => {
    vaultSessions().lock(LOCAL_ACTOR);
    const results = await Promise.all(gatedRoutes.map((route) => call(route, null)));
    expect(results).toEqual(
      gatedRoutes.map((route) => [route, 423, PERSONAL_DATA_NOT_SET_UP] as const),
    );
  });

  test("locked, with a missing, wrong or other person's cookie, every gated route answers 423", async () => {
    const dek = newDataKey();
    await writeVaultRecord(
      STATE_DIR,
      LOCAL_ACTOR,
      await sealRecord({
        actorId: LOCAL_ACTOR,
        keyId: newKeyId(),
        dek,
        passphrase: "synthetic passphrase for tests",
        recoveryCode: newRecoveryCode(),
        createdAt: "2026-10-31T00:00:00.000Z",
        now: new Date("2026-10-31T00:00:00.000Z"),
        argon2: false,
        kdfCost: TEST_KDF_COST,
      }),
      null,
    );
    const sessions = vaultSessions();
    const locked = gatedRoutes.map(
      (route) => [route, 423, PERSONAL_DATA_LOCKED] as const,
    );
    try {
      // Nothing open at all.
      sessions.lock(LOCAL_ACTOR);
      expect(await Promise.all(gatedRoutes.map((route) => call(route, null)))).toEqual(
        locked,
      );
      // Open, but this request has no cookie or the wrong one.
      sessions.open(LOCAL_ACTOR, "0123456789abcdef", dek, "right-token");
      expect(await Promise.all(gatedRoutes.map((route) => call(route, null)))).toEqual(
        locked,
      );
      expect(
        await Promise.all(gatedRoutes.map((route) => call(route, "wrong-token"))),
      ).toEqual(locked);
      // Another person's open vault does not open this one.
      sessions.lock(LOCAL_ACTOR);
      sessions.open("someone-else-synthetic", "0123456789abcdef", dek, "their-token");
      expect(
        await Promise.all(gatedRoutes.map((route) => call(route, "their-token"))),
      ).toEqual(locked);
    } finally {
      sessions.lock(LOCAL_ACTOR);
      sessions.lock("someone-else-synthetic");
      // Tests run in random order: the no-passphrase test expects no vault file (#359).
      rmSync(vaultFilePath(STATE_DIR, LOCAL_ACTOR), { force: true });
    }
  });

  test("the gate covers all of these routes, and no more", () => {
    expect(gatedRoutes).toEqual([
      "DELETE /api/gbd/imports/[sha256]",
      "DELETE /api/personal-data/datasets/[id]",
      "DELETE /api/threads/[threadId]",
      "DELETE /api/vitronic/subjects/[subjectId]/scans/[viatarId]",
      "DELETE /api/vitronic/subjects/[subjectId]/whoop",
      "GET /api/app/links",
      "GET /api/ark/status",
      "GET /api/chat/suggestions",
      "GET /api/genome/report",
      "GET /api/search",
      "GET /api/threads/[threadId]/export",
      "GET /api/vitronic/avatar/[snapshotId]",
      "GET /api/vitronic/status",
      "GET /api/vitronic/subjects",
      "GET /api/vitronic/subjects/[subjectId]/scans",
      "GET /api/vitronic/subjects/[subjectId]/snapshots",
      "GET /api/vitronic/subjects/[subjectId]/whoop",
      "GET /api/vitronic/subjects/[subjectId]/whoop/summary",
      "GET /api/wearables/detail",
      "GET /api/wearables/summary",
      "PATCH /api/personal-data/datasets/[id]",
      "POST /api/app/links",
      "POST /api/app/readings",
      "POST /api/chat",
      "POST /api/chat/incognito",
      "POST /api/chat/stop",
      "POST /api/digital-twin/recap/pictures",
      "POST /api/gbd/imports",
      "POST /api/genome/run",
      "POST /api/google-health/sync",
      "POST /api/memory/compact",
      "POST /api/memory/notes",
      "POST /api/onboarding/starters",
      "POST /api/oura/sync",
      "POST /api/personal-data/datasets",
      "POST /api/personal-data/review",
      "POST /api/search",
      "POST /api/vitronic/connect",
      "POST /api/vitronic/subjects",
      "POST /api/vitronic/subjects/[subjectId]/files",
      "POST /api/vitronic/subjects/[subjectId]/import",
      "POST /api/vitronic/subjects/[subjectId]/sync",
      "POST /api/vitronic/subjects/[subjectId]/whoop/sync",
      "POST /api/vitronic/sync",
      "POST /api/voice/speak",
      "POST /api/voice/transcribe",
      "POST /api/whoop/sync",
      "PUT /api/vitronic/subjects/[subjectId]/default",
    ]);
  });

  test("an OAuth return while locked exchanges nothing and writes only a skip row (#341)", async () => {
    const callbacks = audited.filter(([route]) => route.endsWith("/callback"));
    expect(callbacks.length).toBe(3);
    unlockedInProcess = false;
    try {
      for (const [route, entry] of callbacks) {
        const record = recorder();
        await entry.call(record);
        // Tokens are sealed with the vault key, so nothing is exchanged or disclosed.
        const step = route.split("/")[2] ?? "";
        expect([route, record.rows.map((row) => row.tool), record.events]).toEqual([
          route,
          [`vault.locked.skip.connect-${step}`],
          ["row"],
        ]);
      }
    } finally {
      unlockedInProcess = true;
    }
  });
});

/** Pages: each one shows the unlock screen while locked, or says why it may render. */
const PAGES: Readonly<Record<string, "gated" | Readonly<{ open: string }>>> = {
  "app/(shell)/(home)/page.tsx": "gated",
  "app/(shell)/t/[threadId]/layout.tsx": "gated",
  "app/(shell)/t/[threadId]/page.tsx": "gated",
  "app/(shell)/customize/connectors/page.tsx": "gated",
  "app/(shell)/customize/data/page.tsx": "gated",
  "app/(shell)/customize/memory/page.tsx": "gated",
  "app/(shell)/customize/privacy/page.tsx": "gated",
  "app/(shell)/customize/settings/page.tsx": "gated",
  "app/(shell)/customize/tasks/page.tsx": "gated",
  "app/(focus)/start/page.tsx": "gated",
  "app/layout.tsx": { open: "the root frame" },
  "app/(focus)/layout.tsx": { open: "the frame of /start" },
  "app/(shell)/layout.tsx": {
    open: "reads thread titles only when unlocked (checked below)",
  },
  "app/(shell)/connectors/page.tsx": { open: "a redirect" },
  "app/(shell)/wearables/page.tsx": { open: "a redirect" },
  "app/(shell)/data/[[...rest]]/page.tsx": { open: "a redirect" },
  "app/(shell)/customize/layout.tsx": { open: "headings and tabs" },
  "app/(shell)/customize/page.tsx": {
    open: "skills: instructions the person wrote, not records (privacy-design 2.3)",
  },
  "app/(shell)/customize/skills/page.tsx": { open: "a redirect" },
  "app/(shell)/customize/skills/new/page.tsx": { open: "an empty form" },
  "app/(shell)/customize/skills/[skillId]/page.tsx": {
    open: "skills: instructions the person wrote, not records (privacy-design 2.3)",
  },
  "app/(shell)/customize/agents/page.tsx": { open: "shipped agents and lab results" },
  "app/(shell)/customize/agents/[agentId]/page.tsx": {
    open: "shipped agents and lab results",
  },
  "app/(shell)/customize/data/cohort/page.tsx": { open: "synthetic cohort" },
  "app/(shell)/customize/data/cohort/subjects/page.tsx": { open: "synthetic cohort" },
  "app/(shell)/customize/data/cohort/subjects/[subjectRef]/page.tsx": {
    open: "synthetic cohort",
  },
  "app/(shell)/customize/data/cohort/training/page.tsx": { open: "synthetic cohort" },
  "app/(shell)/customize/data/cohort/training/[set]/[number]/page.tsx": {
    open: "synthetic cohort",
  },
  "app/(shell)/dashboard/page.tsx": "gated",
  "app/(shell)/today/page.tsx": "gated",
  "app/(shell)/health/page.tsx": "gated",
  "app/(shell)/digital-twin/layout.tsx": {
    open: "in-memory selection only; each page gates its content",
  },
  "app/(shell)/digital-twin/page.tsx": "gated",
  "app/(shell)/digital-twin/your-day/page.tsx": "gated",
  "app/(shell)/digital-twin/organ/[part]/page.tsx": {
    open: "the reference atlas's list of parts (CC BY 4.0); reads no person's data",
  },
  "app/(shell)/digital-twin/your-10-days/page.tsx": { open: "a redirect" },
  "app/(shell)/digital-twin/recap/page.tsx": "gated",
  "app/(shell)/docs/[[...slug]]/page.tsx": { open: "the docs" },
  "app/(shell)/health-map/page.tsx": {
    open: "the synthetic person's health map, built in code; no personal record",
  },
  "app/(shell)/lab/page.tsx": {
    open: "the Lab hub: this machine's self-checks and file counts",
  },
  "app/(shell)/lab/checks/page.tsx": { open: "this machine's self-checks" },
  "app/(shell)/lab/checks/[checkId]/page.tsx": { open: "this machine's self-checks" },
  "app/(shell)/lab/simulations/page.tsx": {
    open: "synthetic people of the pinned cohort",
  },
  "app/(shell)/lab/evaluations/page.tsx": {
    open: "evaluation run files on this machine",
  },
  "app/(shell)/lab/benchmark/page.tsx": { open: "the rhythm benchmark's result file" },
  "app/(shell)/lab/jobs/page.tsx": { open: "file times of command-line jobs" },
  "app/(shell)/lab/layout.tsx": { open: "not found in the Mac app; reads no data" },
  "app/(shell)/lab/results/page.tsx": { open: "committed research summaries" },
  "app/(shell)/lab/design/page.tsx": { open: "made-up chart examples; reads no data" },
  "app/(shell)/lab/rate/page.tsx": { open: "answers of synthetic evaluation runs" },
  "app/(shell)/models/page.tsx": { open: "the model list" },
  "app/(shell)/scans/page.tsx": {
    open: "prepared open-data scans (CC BY 4.0); no person's data",
  },
  "app/synthea/layout.tsx": { open: "the public Synthea generator" },
  "app/synthea/page.tsx": { open: "the public Synthea generator" },
  "app/synthea/docs/page.tsx": { open: "the public Synthea generator" },
  "app/kiosk/page.tsx": { open: "the synthetic demo body; reads no person's data" },
};

/** Server actions: each gated function refuses while locked (directly or through `via`). */
const SERVER_ACTIONS: Readonly<
  Record<string, Readonly<{ gated: Readonly<Record<string, string>> } | { open: string }>>
> = {
  "features/compare/start-turn.ts": {
    gated: { startTurn: "vaultRefusalForAction()" },
  },
  "features/compare/stored-turns.ts": {
    gated: { readStoredTurns: "vaultRefusalForAction()" },
  },
  "features/digital-twin/day/your-day-actions.ts": {
    gated: { loadReplayDay: "vaultRefusalForAction()" },
  },
  "app/(focus)/start/actions.ts": {
    gated: { startStarterThread: "startTurn(" },
  },
  "features/onboarding/onboarding-actions.ts": {
    gated: {
      saveOnboardingAnswers: "vaultRefusalForAction()",
      skipOnboarding: "vaultRefusalForAction()",
    },
  },
  "features/connectors/live-source-actions.ts": {
    gated: { saveLiveSourceChoice: "vaultRefusalForAction()" },
  },
  "features/memory/note-actions.ts": {
    gated: {
      editNote: "vaultRefusalForAction()",
      removeNote: "vaultRefusalForAction()",
      saveNotesLoading: "vaultRefusalForAction()",
      setNotesLoading: "saveNotesLoading(",
    },
  },
  "features/onboarding/source-actions.ts": {
    gated: { saveKnowledgeSourceChoice: "vaultRefusalForAction()" },
  },
  "features/privacy/consent-actions.ts": {
    gated: {
      grantConsent: "vaultRefusalForAction()",
      withdrawConsent: "vaultRefusalForAction()",
    },
  },
  "features/lab/rating-actions.ts": {
    open: "ratings of synthetic evaluation runs, written beside the run on this machine",
  },
  "features/settings/feature-choice-action.ts": {
    gated: { saveFeatureChoice: "vaultRefusalForAction()" },
  },
  "features/skills/skill-actions.ts": {
    open: "skills: instructions the person wrote, not records (privacy-design 2.3)",
  },
  // Each asks `owner()`, which asks `vaultRefusalForAction()` first (#54).
  "app/(shell)/customize/tasks/actions.ts": {
    gated: {
      createTaskAction: "await owner()",
      setTaskEnabledAction: "change(",
      setTaskNotifyAction: "change(",
      deleteTaskAction: "change(",
      markTasksSeenAction: "await owner()",
    },
  },
};

const ROOT = join(import.meta.dir, "../..");

const filesUnder = (dir: string, keep: (name: string) => boolean): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) {
      return item.name === "node_modules" ? [] : filesUnder(path, keep);
    }
    return keep(item.name) ? [relative(ROOT, path).split(sep).join("/")] : [];
  });

/** The body of `export const name = ...` up to the next top-level export. */
const exportBody = (source: string, name: string): string => {
  const start = source.indexOf(`export const ${name} =`);
  if (start === -1) return "";
  const next = source.indexOf("\nexport ", start + 1);
  return source.slice(start, next === -1 ? undefined : next);
};

describe("pages and server actions while locked (#142)", () => {
  test("every page and layout is listed", () => {
    const found = filesUnder(
      join(ROOT, "app"),
      (name) => name === "page.tsx" || name === "layout.tsx",
    ).sort();
    expect(found).toEqual(Object.keys(PAGES).sort());
  });

  test("every gated page asks the gate before it reads", () => {
    const gateCall =
      /\bawait\s+lockedScreen\(\s*(?:\{\s*headingLevel:\s*[12]\s*,?\s*\}\s*,?\s*)?\)/;
    for (const [file, rule] of Object.entries(PAGES)) {
      if (rule !== "gated") continue;
      const source = readFileSync(join(ROOT, file), "utf8");
      expect([file, gateCall.test(source)]).toEqual([file, true]);
    }
  });

  test("the task actions ask the gate before anything else (#54)", () => {
    const source = readFileSync(
      join(ROOT, "app/(shell)/customize/tasks/actions.ts"),
      "utf8",
    );
    expect(source).toContain(
      "const owner = async (): Promise<Owner | string> => {\n  const locked = await vaultRefusalForAction();",
    );
    expect(source).toContain("const who = await owner();");
  });

  test("the sidebar reads thread titles only when unlocked", () => {
    const source = readFileSync(join(ROOT, "app/(shell)/layout.tsx"), "utf8");
    expect(source).toContain("vault.unlocked ? await threadsForViewer(");
  });

  test("every server action file is listed, and each gated action asks the gate", () => {
    const found = [
      ...filesUnder(join(ROOT, "app"), (name) => /\.tsx?$/.test(name)),
      ...filesUnder(join(ROOT, "features"), (name) => /\.tsx?$/.test(name)),
    ]
      .filter((file) => !file.endsWith(".test.ts"))
      .filter((file) =>
        /^["']use server["'];/m.test(readFileSync(join(ROOT, file), "utf8")),
      )
      .sort();
    expect(found).toEqual(Object.keys(SERVER_ACTIONS).sort());
    for (const [file, rule] of Object.entries(SERVER_ACTIONS)) {
      if ("open" in rule) continue;
      const source = readFileSync(join(ROOT, file), "utf8");
      for (const [name, via] of Object.entries(rule.gated)) {
        expect([file, name, exportBody(source, name).includes(via)]).toEqual([
          file,
          name,
          true,
        ]);
      }
    }
  });
});
