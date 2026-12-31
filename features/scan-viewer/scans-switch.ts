import "server-only";

import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { featureAllowed } from "@/infrastructure/feature-switch-store";

/**
 * The "CT scans" switch, asked by the scans page, its file route and the
 * shell's menu and search. Off means no scan folder is read and no file is
 * served; the scans stay where they are, so switching on brings them back.
 */

export type ScansSwitchPorts = Readonly<{
  actorId: () => Promise<string | null>;
  userIdOf: (actorId: string) => Promise<string | null>;
  allowed: (userId: string | null) => Promise<boolean>;
}>;

const PORTS: ScansSwitchPorts = {
  actorId: resolveActorId,
  userIdOf: findAppUserId,
  allowed: (userId) => featureAllowed(userId, "ct-scans"),
};

/** For a caller that already knows the person; null is a signed-out visitor. */
export const scansOffFor = async (
  userId: string | null,
  ports: Pick<ScansSwitchPorts, "allowed"> = PORTS,
): Promise<boolean> => !(await ports.allowed(userId));

/** For the person of this request. Someone who cannot be looked up counts as off. */
export const scansOffHere = async (ports: ScansSwitchPorts = PORTS): Promise<boolean> => {
  try {
    const actor = await ports.actorId();
    return await scansOffFor(actor === null ? null : await ports.userIdOf(actor), ports);
  } catch (error) {
    console.error(
      "[scans] could not read the CT scans switch",
      error instanceof Error ? error.name : "unknown",
    );
    return true;
  }
};
