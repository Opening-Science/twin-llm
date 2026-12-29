import type { DataMode } from "@/infrastructure/data-mode-policy";

/**
 * Where chat takes the disease figures from on this server, by the rule the
 * chat tools follow (`features/chat/chat-tools.ts`): figures imported here
 * always win, and the remote IHME server is asked in synthetic mode only.
 * Get started and Settings read it, so a switch never says "unavailable"
 * while chat uses the figures.
 */
export type GbdSource = "imported" | "remote" | "none";

export const gbdSource = (
  facts: Readonly<{ imported: boolean; remoteConfigured: boolean; dataMode: DataMode }>,
): GbdSource => {
  if (facts.imported) return "imported";
  return facts.remoteConfigured && facts.dataMode === "synthetic" ? "remote" : "none";
};
