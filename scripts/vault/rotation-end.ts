import { type VaultRead, type VaultRecord } from "../../infrastructure/vault-file";

/**
 * The key file once a rotation is done, made from the file as it is now and
 * not as it was at the start: a recovery meanwhile keeps its new passphrase.
 * Every unlocker goes, because one added meanwhile still wraps the old key.
 * Null when the file no longer holds the keys this run worked with.
 */
export const rotationEnd = (
  found: VaultRead,
  worked: VaultRecord,
  now: Date,
): Readonly<{
  seen: VaultRecord;
  finished: VaultRecord;
  hadUnlockers: boolean;
}> | null => {
  if (found.kind !== "found" || keyIds(found.record) !== keyIds(worked)) return null;
  const seen = found.record;
  const { retiring: _retired, unlockers, passphraseTypedAt: _typedAt, ...kept } = seen;
  return {
    seen,
    finished: { ...kept, updatedAt: now.toISOString() },
    hadUnlockers: (unlockers ?? []).length > 0,
  };
};

const keyIds = (record: VaultRecord): string =>
  [record.keyId, ...(record.retiring ?? []).map((key) => key.keyId)].join(" ");
