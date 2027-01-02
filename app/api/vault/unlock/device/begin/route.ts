import { unlockerHandlers } from "@/features/vault/vault-ports";

/** A one-time challenge for an app's unlock. */
export const POST = unlockerHandlers.beginDevice;
