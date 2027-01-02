import { randomBytes } from "node:crypto";

import {
  challengeOfAnswer,
  checkPasskeyCreated,
  passkeyAnswerHolds,
  type PasskeyAlgorithm,
  type PasskeyAnswer,
} from "@/infrastructure/vault-passkey";
import { type VaultAuditEvent } from "@/infrastructure/vault-audit";
import { type VaultChallenges } from "@/infrastructure/vault-challenges";
import {
  deriveUnlockerKek,
  fromBase64Url,
  toBase64Url,
  UNLOCKER_SECRET_BYTES,
  type UnlockerKind,
  unlockerAad,
  unwrapKey,
  wrapKey,
} from "@/infrastructure/vault-crypto";
import {
  type ChannelContext,
  newChannelKey,
  openFromDevice,
  type Sealed,
  sealForDevice,
} from "@/infrastructure/vault-device-channel";
import {
  MAX_UNLOCKER_NAME,
  MAX_UNLOCKERS,
  type PasskeyUnlocker,
  type Unlocker,
  type VaultRecord,
  vaultUserKey,
} from "@/infrastructure/vault-file";
import { type RawKey, type VaultKeys } from "@/infrastructure/vault-session";

import { VAULT_COPY } from "./vault-copy";
import {
  failureKey,
  oneAtATime,
  type Opened,
  type OpenedKeys,
  openRecord,
  openSession,
  readFound,
  type Refused,
  refused,
  tooSoon,
  type VaultServiceDeps,
  wrongAttempt,
  zeroKeys,
} from "./vault-service";

/**
 * Extra ways to open a vault beside the passphrase: a passkey (fingerprint in
 * the browser) and an app on this computer ("device"). Each wraps the same
 * data key under a secret only it can give. The passphrase and the recovery
 * code are never touched here and always keep working.
 *
 * Adding one needs an open vault and the passphrase typed within the last
 * five minutes, so whoever finds the page open cannot add their own finger.
 * Wrong answers wait as a wrong passphrase does, counted apart from it, and
 * every step writes its row. After a restart of the computer, and every 14
 * days, only the passphrase opens the vault.
 */

export const TYPED_WITHIN_MS = 5 * 60_000;

/** After this long without the passphrase, it is asked for once, so it is not forgotten. */
export const TYPE_AGAIN_MS = 14 * 24 * 60 * 60_000;

export type UnlockerDeps = VaultServiceDeps &
  Readonly<{
    challenges: VaultChallenges;
    idleMs: number;
    /** The port this server listens on, or null when it is not known. */
    port: number | null;
    /** When this computer started. */
    bootedAt: () => Date;
  }>;

export type UnlockerView = Readonly<{
  id: string;
  kind: UnlockerKind;
  name: string;
  createdAt: string;
}>;

const viewOf = ({ id, kind, name, createdAt }: Unlocker): UnlockerView => ({
  id,
  kind,
  name,
  createdAt,
});

const unlockersOf = (record: VaultRecord): readonly Unlocker[] => record.unlockers ?? [];

export type TypeFirst = "restarted" | "two-weeks";

/** Why the passphrase has to be typed before an unlocker works, or null when it has been. */
export const typeFirst = (
  record: VaultRecord,
  now: Date,
  bootedAt: Date,
): TypeFirst | null => {
  const typed = Date.parse(record.passphraseTypedAt ?? "");
  // Nothing noted, or a time still to come (a changed clock): ask.
  if (Number.isNaN(typed) || typed > now.getTime()) return "two-weeks";
  if (typed < bootedAt.getTime()) return "restarted";
  return now.getTime() - typed >= TYPE_AGAIN_MS ? "two-weeks" : null;
};

const typeFirstRefusal = (deps: UnlockerDeps, record: VaultRecord): Refused | null => {
  const why = typeFirst(record, deps.now(), deps.bootedAt());
  if (why === null) return null;
  return refused(
    401,
    why === "restarted" ? VAULT_COPY.restarted : VAULT_COPY.twoWeeks,
    why,
  );
};

/** What the lock page shows for the fingerprint: nothing, its button, or why to type first. */
export type PasskeyState = "none" | "ready" | TypeFirst;

export const passkeyState = async (
  deps: UnlockerDeps,
  actorId: string,
): Promise<PasskeyState> => {
  const record = await readFound(deps, actorId);
  if ("kind" in record || passkeysOf(record).length === 0) return "none";
  return typeFirst(record, deps.now(), deps.bootedAt()) ?? "ready";
};

const passkeysOf = (record: VaultRecord): readonly PasskeyUnlocker[] =>
  unlockersOf(record).filter((entry) => entry.kind === "passkey");

/** One line, without control characters, within the file's limit; null when nothing is left. */
export const cleanName = (name: string): string | null => {
  const cleaned = [
    ...name
      .normalize("NFC")
      .replace(/[\p{C}\s]+/gu, " ")
      .trim(),
  ]
    .slice(0, MAX_UNLOCKER_NAME / 2)
    .join("")
    .trim();
  return cleaned.length === 0 ? null : cleaned;
};

const secretOf = (text: string): Buffer | null => {
  const secret = fromBase64Url(text);
  return secret.length === UNLOCKER_SECRET_BYTES ? secret : null;
};

/** The open session's keys as bytes; the caller zeroes them. */
const rawKeys = (keys: VaultKeys): readonly RawKey[] =>
  [{ keyId: keys.keyId, dataKey: keys.dataKey }, ...keys.retiring].map((key) => ({
    keyId: key.keyId,
    dataKey: Buffer.from(key.dataKey.export()),
  }));

const wrapAll = (
  userKey: string,
  kind: UnlockerKind,
  id: string,
  salt: string,
  secret: Buffer,
  keys: readonly RawKey[],
): Unlocker["keys"] => {
  const kek = deriveUnlockerKek(secret, salt, userKey, kind, id);
  try {
    return keys.map((key) => ({
      keyId: key.keyId,
      ...wrapKey(kek, key.dataKey, unlockerAad(userKey, key.keyId, kind, id)),
    }));
  } finally {
    kek.fill(0);
  }
};

/**
 * Every data key of the record under an unlocker's secret, or null when the
 * secret is wrong or the entry does not hold them all.
 */
export const openWithUnlocker = (
  actorId: string,
  record: VaultRecord,
  entry: Unlocker,
  secret: Buffer,
): OpenedKeys | null => {
  const userKey = vaultUserKey(actorId);
  const kek = deriveUnlockerKek(secret, entry.salt, userKey, entry.kind, entry.id);
  const needed = [record.keyId, ...(record.retiring ?? []).map((key) => key.keyId)];
  try {
    const keys = needed.flatMap((keyId): readonly RawKey[] => {
      const wrapped = entry.keys.find((key) => key.keyId === keyId);
      const dataKey =
        wrapped === undefined
          ? null
          : unwrapKey(kek, wrapped, unlockerAad(userKey, keyId, entry.kind, entry.id));
      return dataKey === null ? [] : [{ keyId, dataKey }];
    });
    const [active, ...retiring] = keys;
    if (active === undefined || keys.length !== needed.length) {
      for (const key of keys) key.dataKey.fill(0);
      return null;
    }
    return { active, retiring };
  } finally {
    kek.fill(0);
  }
};

export const listUnlockers = async (
  deps: UnlockerDeps,
  actorId: string,
): Promise<readonly UnlockerView[] | Refused> => {
  const record = await readFound(deps, actorId);
  return "kind" in record ? record : unlockersOf(record).map(viewOf);
};

export type AddReady = Readonly<{
  kind: "ready";
  challenge: string;
  id: string;
  /** For a passkey: what its PRF is asked with, and the passkeys already saved. */
  prfInput: string | null;
  known: readonly string[];
}>;

/** Checks a typed passphrase against the file, with the same wait and row as an unlock. */
const confirmPassphrase = async (
  deps: UnlockerDeps,
  actorId: string,
  record: VaultRecord,
  passphrase: string,
): Promise<Refused | null> => {
  const wait = tooSoon(deps, actorId);
  if (wait !== null) return wait;
  const keys = await openRecord(actorId, record, passphrase, "passphrase");
  if (keys === null) {
    return wrongAttempt(
      deps,
      actorId,
      "unlockRefused",
      VAULT_COPY.wrongPassphrase,
      "wrong-passphrase",
    );
  }
  zeroKeys(keys);
  deps.sessions.clearFailures(actorId);
  deps.sessions.noteTyped(actorId);
  return null;
};

/** The first half of adding: the passphrase if it was not typed just now, then a challenge. */
export const beginAddUnlocker = async (
  deps: UnlockerDeps,
  actorId: string,
  kind: UnlockerKind,
  passphrase: string | null,
): Promise<AddReady | Refused> =>
  oneAtATime<AddReady>(deps, actorId, async () => {
    const record = await readFound(deps, actorId);
    if ("kind" in record) return record;
    if (passphrase !== null) {
      const problem = await confirmPassphrase(deps, actorId, record, passphrase);
      if (problem !== null) return problem;
    }
    const typedAt = deps.sessions.typedAt(actorId);
    if (typedAt === null || deps.now().getTime() - typedAt >= TYPED_WITHIN_MS) {
      return refused(401, VAULT_COPY.passphraseNeeded, "passphrase-needed");
    }
    if (unlockersOf(record).length >= MAX_UNLOCKERS) {
      return refused(409, VAULT_COPY.tooManyUnlockers, "too-many");
    }
    const id = randomBytes(8).toString("hex");
    const passkeys = passkeysOf(record);
    const prfInput =
      kind === "passkey" ? (passkeys[0]?.prfInput ?? toBase64Url(randomBytes(32))) : null;
    return {
      kind: "ready",
      id,
      prfInput,
      known: passkeys.map((entry) => entry.credentialId),
      challenge: deps.challenges.issue(actorId, `add-${kind}`, { id, prfInput }),
    };
  });

const CHANGED = {
  passkey: { added: "passkeyAdded", removed: "passkeyRemoved" },
  device: { added: "deviceAdded", removed: "deviceRemoved" },
} as const;

/**
 * The row first, so nothing changes without one. When the file then cannot be
 * written, the opposite row follows, so the list does not end on a change that
 * never happened.
 */
const recordThenWrite = async (
  deps: UnlockerDeps,
  actorId: string,
  rows: Readonly<{ done: VaultAuditEvent; undone: VaultAuditEvent }>,
  record: VaultRecord,
): Promise<void> => {
  await deps.audit(actorId, rows.done);
  try {
    await deps.write(actorId, record);
  } catch (error) {
    await deps.audit(actorId, rows.undone).catch(() => undefined);
    throw error;
  }
};

/** Wraps the open session's keys for a new entry and saves it; the row comes first. */
const addEntry = async (
  deps: UnlockerDeps,
  actorId: string,
  secret: Buffer,
  build: (salt: string, keys: Unlocker["keys"], createdAt: string) => Unlocker,
  entry: Readonly<{ id: string; kind: UnlockerKind }>,
): Promise<UnlockerView | Refused> => {
  const record = await readFound(deps, actorId);
  if ("kind" in record) return record;
  const open = deps.sessions.keysOf(actorId, deps.idleMs);
  if (open === null || open.keyId !== record.keyId) {
    return refused(423, VAULT_COPY.lockedMeanwhile, "locked");
  }
  // Locked and opened by a fingerprint since the challenge was given out.
  const typedAt = deps.sessions.typedAt(actorId);
  if (typedAt === null) {
    return refused(401, VAULT_COPY.passphraseNeeded, "passphrase-needed");
  }
  if (unlockersOf(record).length >= MAX_UNLOCKERS) {
    return refused(409, VAULT_COPY.tooManyUnlockers, "too-many");
  }
  const keys = rawKeys(open);
  try {
    const salt = toBase64Url(randomBytes(32));
    const wrapped = wrapAll(
      vaultUserKey(actorId),
      entry.kind,
      entry.id,
      salt,
      secret,
      keys,
    );
    const at = deps.now().toISOString();
    const added = build(salt, wrapped, at);
    await recordThenWrite(
      deps,
      actorId,
      { done: CHANGED[entry.kind].added, undone: CHANGED[entry.kind].removed },
      {
        ...record,
        updatedAt: at,
        unlockers: [...unlockersOf(record), added],
        passphraseTypedAt: new Date(typedAt).toISOString(),
      },
    );
    return viewOf(added);
  } catch {
    return refused(503, VAULT_COPY.unlockerNotSaved, "failed");
  } finally {
    secret.fill(0);
    for (const key of keys) key.dataKey.fill(0);
  }
};

export type NewPasskey = Readonly<{
  name: string;
  credentialId: string;
  publicKey: string;
  algorithm: PasskeyAlgorithm;
  clientDataJSON: string;
  authenticatorData: string;
  /** The PRF output for the `prfInput` this server gave out. */
  prf: string;
}>;

export type Added = Readonly<{ kind: "added"; unlocker: UnlockerView }>;

export const addPasskey = async (
  deps: UnlockerDeps,
  actorId: string,
  input: NewPasskey,
  origin: string,
): Promise<Added | Refused> =>
  oneAtATime<Added>(deps, actorId, async () => {
    const name = cleanName(input.name);
    const secret = secretOf(input.prf);
    const challenge = checkPasskeyCreated(input, origin);
    if (name === null || secret === null || challenge === null) {
      return refused(400, VAULT_COPY.badRequest, "failed");
    }
    const note = deps.challenges.take(actorId, "add-passkey", challenge)?.note ?? null;
    if (note === null || note.prfInput === null) {
      return refused(400, VAULT_COPY.tookTooLong, "expired");
    }
    const { id, prfInput } = note;
    const record = await readFound(deps, actorId);
    if ("kind" in record) return record;
    if (passkeysOf(record).some((entry) => entry.credentialId === input.credentialId)) {
      return refused(409, VAULT_COPY.passkeyExists, "exists");
    }
    const unlocker = await addEntry(
      deps,
      actorId,
      secret,
      (salt, keys, createdAt) => ({
        kind: "passkey",
        id,
        name,
        createdAt,
        salt,
        keys,
        credentialId: input.credentialId,
        publicKey: input.publicKey,
        algorithm: input.algorithm,
        prfInput,
      }),
      { id, kind: "passkey" },
    );
    return isRefused(unlocker) ? unlocker : { kind: "added", unlocker };
  });

const isRefused = (value: UnlockerView | Refused): value is Refused =>
  value.kind === "refused";

export type AddedDevice = Added & Readonly<{ channelKey: string }>;

/** Adds an app on this computer: its own 32-byte secret, and a channel key it gets back once. */
export const addDevice = async (
  deps: UnlockerDeps,
  actorId: string,
  input: Readonly<{ name: string; challenge: string; secret: string }>,
): Promise<AddedDevice | Refused> =>
  oneAtATime<AddedDevice>(deps, actorId, async () => {
    const name = cleanName(input.name);
    const secret = secretOf(input.secret);
    if (name === null || secret === null) {
      return refused(400, VAULT_COPY.badRequest, "failed");
    }
    const note =
      deps.challenges.take(actorId, "add-device", input.challenge)?.note ?? null;
    if (note === null) return refused(400, VAULT_COPY.tookTooLong, "expired");
    const channelKey = newChannelKey();
    const unlocker = await addEntry(
      deps,
      actorId,
      secret,
      (salt, keys, createdAt) => ({
        kind: "device",
        id: note.id,
        name,
        createdAt,
        salt,
        keys,
        channelKey,
      }),
      { id: note.id, kind: "device" },
    );
    return isRefused(unlocker) ? unlocker : { kind: "added", unlocker, channelKey };
  });

export const removeUnlocker = async (
  deps: UnlockerDeps,
  actorId: string,
  id: string,
): Promise<Readonly<{ kind: "removed" }> | Refused> =>
  oneAtATime<Readonly<{ kind: "removed" }>>(deps, actorId, async () => {
    const record = await readFound(deps, actorId);
    if ("kind" in record) return record;
    const entry = unlockersOf(record).find((found) => found.id === id);
    if (entry === undefined) return refused(404, VAULT_COPY.noUnlocker, "none");
    const { unlockers: _all, passphraseTypedAt, ...rest } = record;
    const left = unlockersOf(record).filter((found) => found.id !== id);
    try {
      const { added, removed } = CHANGED[entry.kind];
      await recordThenWrite(
        deps,
        actorId,
        { done: removed, undone: added },
        {
          ...rest,
          updatedAt: deps.now().toISOString(),
          ...(left.length > 0 ? { unlockers: left, passphraseTypedAt } : {}),
        },
      );
    } catch {
      return refused(503, VAULT_COPY.unlockerNotRemoved, "failed");
    }
    return { kind: "removed" };
  });

/** Opens the session and writes the row; without the row the vault stays locked. */
const openAndRecord = async (
  deps: UnlockerDeps,
  actorId: string,
  keys: OpenedKeys,
  event: "unlockPasskey" | "unlockDevice",
): Promise<Opened | Refused> => {
  deps.sessions.clearFailures(
    failureKey(actorId, event === "unlockPasskey" ? "passkey" : "device"),
  );
  const token = openSession(deps, actorId, keys, false);
  try {
    await deps.audit(actorId, event);
  } catch {
    deps.sessions.lock(actorId);
    return refused(503, VAULT_COPY.notRecorded, "failed");
  }
  return { kind: "opened", token };
};

export type PasskeyAsk = Readonly<{
  kind: "ask";
  challenge: string;
  prfInput: string;
  credentialIds: readonly string[];
}>;

/** What the lock screen asks the browser for; nothing secret and no name. */
export const beginPasskeyUnlock = async (
  deps: UnlockerDeps,
  actorId: string,
): Promise<PasskeyAsk | Refused> => {
  const wait = tooSoon(deps, actorId, "passkey");
  if (wait !== null) return wait;
  const record = await readFound(deps, actorId);
  if ("kind" in record) return record;
  const passkeys = passkeysOf(record);
  const prfInput = passkeys[0]?.prfInput;
  if (prfInput === undefined) return refused(404, VAULT_COPY.noUnlocker, "none");
  const first = typeFirstRefusal(deps, record);
  if (first !== null) return first;
  return {
    kind: "ask",
    challenge: deps.challenges.issue(actorId, "use-passkey"),
    prfInput,
    credentialIds: passkeys
      .filter((entry) => entry.prfInput === prfInput)
      .map((entry) => entry.credentialId),
  };
};

export const unlockWithPasskey = async (
  deps: UnlockerDeps,
  actorId: string,
  input: PasskeyAnswer & Readonly<{ credentialId: string; prf: string }>,
  origin: string,
): Promise<Opened | Refused> =>
  oneAtATime<Opened>(deps, actorId, async () => {
    const wait = tooSoon(deps, actorId, "passkey");
    if (wait !== null) return wait;
    const record = await readFound(deps, actorId);
    if ("kind" in record) return record;
    const first = typeFirstRefusal(deps, record);
    if (first !== null) return first;
    const challenge = challengeOfAnswer(input, origin);
    if (
      challenge === null ||
      deps.challenges.take(actorId, "use-passkey", challenge) === null
    ) {
      return refused(400, VAULT_COPY.tookTooLong, "expired");
    }
    const entry = passkeysOf(record).find(
      (found) => found.credentialId === input.credentialId,
    );
    const secret = secretOf(input.prf);
    const keys =
      entry !== undefined && secret !== null && passkeyAnswerHolds(input, entry)
        ? openWithUnlocker(actorId, record, entry, secret)
        : null;
    secret?.fill(0);
    return keys === null
      ? wrongAttempt(
          deps,
          actorId,
          "unlockPasskeyRefused",
          VAULT_COPY.passkeyDidNotOpen,
          "not-opened",
          "passkey",
        )
      : openAndRecord(deps, actorId, keys, "unlockPasskey");
  });

export const beginDeviceUnlock = async (
  deps: UnlockerDeps,
  actorId: string,
  id: string,
): Promise<Readonly<{ kind: "ask"; challenge: string }> | Refused> => {
  const wait = tooSoon(deps, actorId, "device");
  if (wait !== null) return wait;
  const record = await readFound(deps, actorId);
  if ("kind" in record) return record;
  const known = unlockersOf(record).some(
    (entry) => entry.kind === "device" && entry.id === id,
  );
  if (!known) return refused(404, VAULT_COPY.noUnlocker, "none");
  return (
    typeFirstRefusal(deps, record) ?? {
      kind: "ask",
      challenge: deps.challenges.issue(actorId, "use-device"),
    }
  );
};

/** Opens with an app's sealed secret; the token goes back sealed, never as a cookie header. */
export const unlockWithDevice = async (
  deps: UnlockerDeps,
  actorId: string,
  input: Readonly<{ id: string; challenge: string; sealed: Sealed }>,
): Promise<Readonly<{ kind: "sealed"; sealed: Sealed }> | Refused> =>
  oneAtATime<Readonly<{ kind: "sealed"; sealed: Sealed }>>(deps, actorId, async () => {
    const wait = tooSoon(deps, actorId, "device");
    if (wait !== null) return wait;
    if (deps.port === null) return refused(503, VAULT_COPY.failed, "failed");
    const record = await readFound(deps, actorId);
    if ("kind" in record) return record;
    const first = typeFirstRefusal(deps, record);
    if (first !== null) return first;
    if (deps.challenges.take(actorId, "use-device", input.challenge) === null) {
      return refused(400, VAULT_COPY.tookTooLong, "expired");
    }
    const entry = unlockersOf(record).find((found) => found.id === input.id);
    if (entry?.kind !== "device") return refused(404, VAULT_COPY.noUnlocker, "none");
    const context: ChannelContext = {
      id: entry.id,
      challenge: input.challenge,
      port: deps.port,
    };
    const secret = openFromDevice(entry.channelKey, context, "to-server", input.sealed);
    const keys =
      secret?.length === UNLOCKER_SECRET_BYTES
        ? openWithUnlocker(actorId, record, entry, secret)
        : null;
    secret?.fill(0);
    if (keys === null) {
      return wrongAttempt(
        deps,
        actorId,
        "unlockDeviceRefused",
        VAULT_COPY.deviceDidNotOpen,
        "not-opened",
        "device",
      );
    }
    const opened = await openAndRecord(deps, actorId, keys, "unlockDevice");
    return opened.kind === "refused"
      ? opened
      : {
          kind: "sealed",
          sealed: sealForDevice(
            entry.channelKey,
            context,
            "to-app",
            Buffer.from(opened.token, "utf8"),
          ),
        };
  });
