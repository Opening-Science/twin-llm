import { unlockerHandlers } from "@/features/vault/vault-ports";

/** The first half of adding one: asks for the passphrase unless it was typed just now. */
export const POST = unlockerHandlers.beginAdd;
