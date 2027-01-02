import "server-only";

import { headers } from "next/headers";
import { type ReactNode } from "react";

import { vaultDecisionForPage } from "@/infrastructure/vault-runtime";

import { isPasskeyHost } from "./unlocker-handlers";
import { myPasskeyState } from "./vault-ports";
import { VaultScreen } from "./vault-screen";
import { arrivedFromAnotherSite, firstStep } from "./vault-screen-model";

/**
 * The gate for a personal page (#142): the unlock (or first-run setup)
 * screen while the data is locked, or null when the page may read. Call it
 * before any read: `const locked = await lockedScreen(); if (locked) return locked;`
 * A sign-in refusal is left to the page, which already says so.
 */
export const lockedScreen = async ({
  headingLevel,
}: Readonly<{ headingLevel?: 1 | 2 }> = {}): Promise<ReactNode | null> => {
  const decision = await vaultDecisionForPage();
  if (decision.ok || decision.status === 401) return null;
  const sent = await headers();
  const passkeyAddress = isPasskeyHost(sent.get("host"));
  const step = firstStep(decision.code);
  return (
    <VaultScreen
      initialStep={step}
      headingLevel={headingLevel}
      fromAnotherSite={arrivedFromAnotherSite(sent.get("sec-fetch-site"))}
      passkeyAddress={passkeyAddress}
      passkey={passkeyAddress && step === "unlock" ? await myPasskeyState() : "none"}
    />
  );
};
