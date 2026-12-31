import "server-only";

import type { AppendInput } from "@/packages/audit/append";

import { database } from "./database";
import { serverEnv } from "./env";
import {
  choicesFromStored,
  type FeatureChoices,
  type FeatureId,
  featureOn,
  featureShown,
  type FeatureStores,
  featureSwitch,
  isFeatureId,
  type ServerLimits,
  type StoredFeatureRow,
  storedFromChoices,
  storesFromRow,
} from "./feature-switches";
import { saveAuditedSetting, SETTING_NOT_SAVED, type SettingSave } from "./setting-save";

/**
 * A person's feature switches on the server: one read of their profile's
 * columns, one check, and one audited save of the list of choices. Pages,
 * routes and timers ask `featureAllowed`; the proxy cannot, because it knows
 * only the server's settings.
 */

export type FeatureStorePorts = Readonly<{
  findRow: (userId: string) => Promise<StoredFeatureRow | null>;
  limits: () => ServerLimits;
  logError: (message: string, errorName: string) => void;
}>;

const findRow = (userId: string): Promise<StoredFeatureRow | null> =>
  database().onboardingProfile.findUnique({
    where: { userId },
    select: {
      featureChoices: true,
      disabledSources: true,
      optedInSources: true,
      liveSources: true,
      twinNotesOff: true,
    },
  });

/** What this server allows, read from its own settings. */
export const serverLimits = (): ServerLimits => {
  const env = serverEnv();
  return { localOnly: env.LOCAL_ONLY, appMode: env.TWINLLM_APP };
};

const defaultPorts = (): FeatureStorePorts => ({
  findRow,
  limits: serverLimits,
  logError: console.error,
});

/**
 * Everything a person chose, or null when it cannot be read. Someone without
 * a profile row has chosen nothing. Null is not "nothing chosen": the check
 * then keeps personal data and anything online off.
 */
export const loadFeatureStores = async (
  userId: string,
  ports: Partial<FeatureStorePorts> = {},
): Promise<FeatureStores | null> => {
  const { findRow: find, logError } = { ...defaultPorts(), ...ports };
  try {
    return storesFromRow((await find(userId)) ?? {});
  } catch (error) {
    logError(
      "[features] could not read feature choices",
      error instanceof Error ? error.name : "unknown",
    );
    return null;
  }
};

/**
 * The one server check: whether a feature is on for this person, after the
 * server's own limits. A signed-out visitor (`userId` null) has chosen
 * nothing and gets the list's defaults.
 */
export const featureAllowed = async (
  userId: string | null,
  id: FeatureId,
  ports: Partial<FeatureStorePorts> = {},
): Promise<boolean> => {
  const { limits } = { ...defaultPorts(), ...ports };
  const stores =
    userId === null ? storesFromRow({}) : await loadFeatureStores(userId, ports);
  return featureOn(id, stores, limits());
};

/**
 * The same check for a switch that stands in front of a read of personal
 * data without being listed as guarded (suggested questions read a person's
 * wearable coverage). When the choices cannot be read it answers off, so
 * someone who switched the feature off never gets that read by accident.
 */
export const featureAllowedOnceRead = async (
  userId: string | null,
  id: FeatureId,
  ports: Partial<FeatureStorePorts> = {},
): Promise<boolean> => {
  const { limits } = { ...defaultPorts(), ...ports };
  if (userId === null) return featureOn(id, storesFromRow({}), limits());
  const stores = await loadFeatureStores(userId, ports);
  return stores !== null && featureOn(id, stores, limits());
};

/**
 * What a person chose in the list of choices, for Settings and Get started.
 * A read that fails throws, so a page never shows a guess as their choice.
 */
export const loadFeatureChoices = async (
  userId: string,
  find: FeatureStorePorts["findRow"] = findRow,
): Promise<FeatureChoices> => choicesFromStored((await find(userId))?.featureChoices);

export type FeatureSavePorts = Readonly<{
  audit: (event: AppendInput) => Promise<unknown>;
  store: (userId: string, featureChoices: string[]) => Promise<void>;
  logError: (message: string, errorName: string) => void;
}>;

const storeChoices = async (userId: string, featureChoices: string[]): Promise<void> => {
  await database().onboardingProfile.upsert({
    where: { userId },
    create: { userId, featureChoices },
    update: { featureChoices },
  });
};

/**
 * Stores the list of choices, audit row first: if the audit row cannot be
 * written, nothing is stored. The audit row holds the same `<id>:on` and
 * `<id>:off` entries as the column. Switches held by another store (a
 * knowledge source, a live lookup, twin notes) are saved by that store's own
 * action and are left out here.
 */
export const saveFeatureChoices = (
  input: Readonly<{ actor: string; userId: string; choices: FeatureChoices }>,
  ports: Readonly<Pick<FeatureSavePorts, "audit">> & Partial<FeatureSavePorts>,
): Promise<SettingSave> => {
  const { audit, store, logError } = {
    store: storeChoices,
    logError: console.error,
    ...ports,
  };
  return saveAuditedSetting(
    { audit, store: (value) => store(input.userId, [...value]), logError },
    {
      actor: input.actor,
      setting: "feature-switches",
      value: storedFromChoices(input.choices),
    },
  );
};

/**
 * One switch changed, on top of what is stored now. Only a switch that is
 * shown and held by the list of choices can be changed here. When the stored
 * choices cannot be read nothing is saved: the rest of the list would be lost.
 */
export const changeFeatureChoice = async (
  input: Readonly<{ actor: string; userId: string; id: string; on: boolean }>,
  ports: Readonly<Pick<FeatureSavePorts, "audit">> &
    Partial<FeatureSavePorts & Pick<FeatureStorePorts, "findRow">>,
): Promise<SettingSave> => {
  const { actor, userId, id, on } = input;
  if (!isFeatureId(id)) return { ok: false, code: "INVALID", error: SETTING_NOT_SAVED };
  const feature = featureSwitch(id);
  if (feature.holder.by !== "choices" || !featureShown(feature)) {
    return { ok: false, code: "INVALID", error: SETTING_NOT_SAVED };
  }
  const { findRow: find = findRow, ...savePorts } = ports;
  let stored: FeatureChoices;
  try {
    stored = await loadFeatureChoices(userId, find);
  } catch (error) {
    (ports.logError ?? console.error)(
      "[features] could not read feature choices",
      error instanceof Error ? error.name : "unknown",
    );
    return { ok: false, code: "NOT_SAVED", error: SETTING_NOT_SAVED };
  }
  return saveFeatureChoices(
    { actor, userId, choices: { ...stored, [id]: on } },
    savePorts,
  );
};
