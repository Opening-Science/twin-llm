import { unlockerHandlers } from "@/features/vault/vault-ports";

/** Unlocks with a passkey's answer and sets the unlock cookie, as the passphrase does. */
export const POST = unlockerHandlers.passkey;
