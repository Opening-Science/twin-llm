import { unlockerHandlers } from "@/features/vault/vault-ports";

/** Unlocks with an app's sealed secret; the unlock token goes back sealed too. */
export const POST = unlockerHandlers.device;
