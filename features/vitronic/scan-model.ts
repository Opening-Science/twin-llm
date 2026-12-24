import { GlbTooLargeError } from "@/packages/vitronic/glb";

/**
 * What became of a scan's 3D model in a sync: saved; none on the scanner; over the size
 * limit; or the download failed. The measurements are saved in every case.
 */
export type ScanModelOutcome = "saved" | "none" | "too-large" | "failed";

/** As sent to the page: "-kept" when an earlier model of the scan stays stored. */
export type SyncedModel = ScanModelOutcome | "too-large-kept" | "failed-kept";

export type FetchedScanModel = Readonly<{
  glb: Uint8Array | undefined;
  glbModelName: string | undefined;
  model: ScanModelOutcome;
}>;

/**
 * Fetches a scan's model apart from its measurements, so a model that is too large or
 * fails to download leaves the measurements to be saved, and says which it was.
 */
export const fetchScanModel = async (
  fetchModel: () => Promise<{
    readonly chosen: string | null;
    readonly bytes: Uint8Array | null;
  }>,
): Promise<FetchedScanModel> => {
  try {
    const avatar = await fetchModel();
    if (avatar.chosen) console.warn("[vitronic] glb", avatar.chosen);
    return avatar.bytes && avatar.chosen
      ? { glb: avatar.bytes, glbModelName: avatar.chosen, model: "saved" }
      : { glb: undefined, glbModelName: undefined, model: "none" };
  } catch (error) {
    console.warn(
      "[vitronic] avatar fetch skipped",
      error instanceof Error ? error.name : "unknown",
    );
    return {
      glb: undefined,
      glbModelName: undefined,
      model: error instanceof GlbTooLargeError ? "too-large" : "failed",
    };
  }
};

/** What the page is told: a skipped model says so, and whether an earlier one stays stored. */
export const syncedModel = (
  model: ScanModelOutcome,
  keptEarlierModel: boolean,
): SyncedModel =>
  (model === "too-large" || model === "failed") && keptEarlierModel
    ? `${model}-kept`
    : model;
