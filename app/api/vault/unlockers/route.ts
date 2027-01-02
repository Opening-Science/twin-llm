import { unlockerHandlers } from "@/features/vault/vault-ports";

/** The extra unlockers by name, for an unlocked browser. */
export const GET = unlockerHandlers.list;

/** Saves a new one: a passkey made in this browser, or an app on this computer. */
export const POST = unlockerHandlers.add;
