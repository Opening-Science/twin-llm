import type { AppendInput } from "@/packages/audit/append";

/**
 * Audit rows for the local unlock (#142). Ids and counts only: never a
 * passphrase, a code, a key, a key id or a hash of one. The event is in the
 * tool name, because the chain stores args only as a hash. A refused attempt
 * carries how many wrong attempts in a row this one makes (`rowCount`).
 */

export const VAULT_AUDIT_TOOLS = {
  setup: "vault.setup",
  unlock: "vault.unlock",
  unlockRefused: "vault.unlock.refused",
  lockManual: "vault.lock.manual",
  lockIdle: "vault.lock.idle",
  recoveryUsed: "vault.recovery_used",
  recoveryRefused: "vault.recovery.refused",
  /** #141: an existing install's rows sealed in place (`bun run vault:migrate`). */
  migrate: "vault.migrate",
  /** #141: a new data key made, the old one retiring (`bun run vault:rotate`). */
  rotateStart: "vault.rotate.start",
  /** #141: every row resealed under the new key and the old key removed. */
  rotate: "vault.rotate",
  /** Extra unlockers beside the passphrase: a passkey, or an app's own secret. */
  unlockPasskey: "vault.unlock.passkey",
  unlockPasskeyRefused: "vault.unlock.passkey.refused",
  unlockDevice: "vault.unlock.device",
  unlockDeviceRefused: "vault.unlock.device.refused",
  passkeyAdded: "vault.passkey.added",
  passkeyRemoved: "vault.passkey.removed",
  deviceAdded: "vault.device.added",
  deviceRemoved: "vault.device.removed",
} as const;

export type VaultAuditEvent = keyof typeof VAULT_AUDIT_TOOLS;

export const vaultAuditEvent = (
  actorId: string,
  event: VaultAuditEvent,
  failures = 0,
): AppendInput => ({
  actor: actorId,
  sessionId: actorId,
  subjectRef: null,
  tool: VAULT_AUDIT_TOOLS[event],
  args: { event },
  result: { failures },
  rowCount: failures,
});

/**
 * A migration or rotation row (#141): how many rows per table and how many
 * mesh files were sealed. Table names and counts only.
 */
export const vaultCountsEvent = (
  actorId: string,
  event: "migrate" | "rotateStart" | "rotate",
  counts: Readonly<Record<string, number>>,
): AppendInput => {
  const rows = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return {
    actor: actorId,
    sessionId: actorId,
    subjectRef: null,
    tool: VAULT_AUDIT_TOOLS[event],
    args: { event },
    result: { counts },
    rowCount: rows,
  };
};

/**
 * Steps that run without the person's browser and skip while their vault is
 * locked (#341), as a scheduled task does (#54). Tokens are sealed with the
 * vault key, so a locked vault means no token is stored or opened.
 */
export const LOCKED_SKIP_STEPS = [
  "connect-oura",
  "connect-whoop",
  "connect-google-health",
  "bodyloop-upload",
] as const;

export type LockedSkipStep = (typeof LOCKED_SKIP_STEPS)[number];

/** `vault.locked.skip.<step>`: the step is in the tool name, since args are stored as a hash. */
export const lockedSkipTool = (step: LockedSkipStep): string =>
  `vault.locked.skip.${step}`;

/** The row a skipped step writes: which step, and that the vault was locked. */
export const lockedSkipEvent = (actorId: string, step: LockedSkipStep): AppendInput => ({
  actor: actorId,
  sessionId: actorId,
  subjectRef: null,
  tool: lockedSkipTool(step),
  args: { step },
  result: { decision: "skipped: locked" },
  rowCount: 0,
});
