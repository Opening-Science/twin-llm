import { unlockerHandlers } from "@/features/vault/vault-ports";

/** What the lock screen asks the browser's passkey for; 404 when none is set up here. */
export const POST = unlockerHandlers.beginPasskey;
