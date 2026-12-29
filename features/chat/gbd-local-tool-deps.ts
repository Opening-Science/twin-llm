import "server-only";

import { database } from "@/infrastructure/database";
import { gbdEstimatePorts, hasGbdEstimates } from "@/packages/gbd-local/store";
import type { GbdEstimatePorts } from "@/packages/query-tools/gbd-estimate";

/**
 * Whether disease figures are imported on this machine. A failed check (the
 * migration not applied yet) reads as no. Get started and Settings ask the
 * same question, so their switch and the chat never disagree.
 */
export const gbdFiguresImported = (): Promise<boolean> =>
  hasGbdEstimates(database()).catch((error: unknown) => {
    console.error(
      "[gbd] local store check failed",
      error instanceof Error ? error.name : "",
    );
    return false;
  });

/**
 * The local GBD store's ports when it holds estimates (#387), else
 * undefined, so a turn is offered `gbd_estimate` only once something is
 * imported.
 */
export const gbdLocalPortsIfImported = async (): Promise<GbdEstimatePorts | undefined> =>
  (await gbdFiguresImported()) ? gbdEstimatePorts(database) : undefined;
