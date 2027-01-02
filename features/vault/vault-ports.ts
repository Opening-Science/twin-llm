import "server-only";

import { uptime } from "node:os";

import { resolveActorId } from "@/infrastructure/auth-actor";
import { isAuthDisabled, listeningPort, vaultEnv } from "@/infrastructure/env";
import { vaultChallenges } from "@/infrastructure/vault-challenges";
import { argon2Available } from "@/infrastructure/vault-crypto";
import { readVaultRecord, writeVaultRecord } from "@/infrastructure/vault-file";
import {
  appendVaultEvent,
  startIdleSweep,
  vaultGateDeps,
  vaultSetupState,
} from "@/infrastructure/vault-runtime";
import { vaultSessions } from "@/infrastructure/vault-session";

import { createUnlockerHandlers, passkeyOrigin } from "./unlocker-handlers";
import {
  listUnlockers,
  passkeyState,
  type PasskeyState,
  type UnlockerDeps,
  type UnlockerView,
} from "./unlocker-service";
import { createVaultHandlers, type VaultHandlerDeps } from "./vault-handlers";
import { type VaultServiceDeps } from "./vault-service";

/** The vault routes wired to the state directory, the session store and the audit chain. */
const serviceDeps = (): VaultServiceDeps => ({
  read: (actorId) => readVaultRecord(vaultEnv().stateDir, actorId),
  write: (actorId, record, seen) =>
    writeVaultRecord(vaultEnv().stateDir, actorId, record, seen),
  sessions: vaultSessions(),
  audit: appendVaultEvent,
  now: () => new Date(),
  argon2: argon2Available(),
  onOpened: () => {
    startIdleSweep();
  },
});

const handlerDeps: VaultHandlerDeps = {
  dataMode: () => vaultEnv().dataMode,
  actorId: resolveActorId,
  service: serviceDeps,
  sessions: vaultSessions,
  idleMs: () => vaultEnv().idleLockMs,
  setupState: vaultSetupState,
  onIdleLock: (actorId) => vaultGateDeps().onIdleLock(actorId),
  logError: (message, name) => console.error(message, name),
  signedIn: () => !isAuthDisabled(),
};

export const vaultHandlers = createVaultHandlers(handlerDeps);

const unlockerDeps = (): UnlockerDeps => ({
  ...serviceDeps(),
  challenges: vaultChallenges(),
  idleMs: vaultEnv().idleLockMs,
  port: listeningPort(),
  bootedAt: () => new Date(Date.now() - uptime() * 1000),
});

/** The extra unlockers: a passkey in the browser, or an app on this computer. */
export const unlockerHandlers = createUnlockerHandlers({
  ...handlerDeps,
  service: unlockerDeps,
});

/** The caller's extra unlockers by name, for a page that already passed the gate. */
export const myUnlockers = async (): Promise<readonly UnlockerView[]> => {
  const actorId = await resolveActorId();
  if (actorId === null || vaultEnv().dataMode !== "personal") return [];
  const found = await listUnlockers(unlockerDeps(), actorId);
  return "kind" in found ? [] : found;
};

/** Whether a page opened at this Host can use a passkey here. */
export const passkeyWorksAt = (host: string | null): boolean =>
  passkeyOrigin(host, listeningPort()) !== null;

/** What the lock page may say about the fingerprint; it learns nothing else. */
export const myPasskeyState = async (): Promise<PasskeyState> => {
  const actorId = await resolveActorId();
  return actorId === null || vaultEnv().dataMode !== "personal"
    ? "none"
    : passkeyState(unlockerDeps(), actorId);
};
