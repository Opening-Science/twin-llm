import { deleteCopy } from "@/infrastructure/ui-kit/delete-copy";

/**
 * Asks this app to delete one stored scan and says what came of it
 * (features/vitronic/delete-scan.ts). "Deleted" is said only where the server
 * has looked again and found the 3D model file gone.
 */

export const SCAN_DELETE = deleteCopy("scan");

export type ScanDeleteOutcome = Readonly<{
  /** True when the scan is no longer stored, so the lists are read again. */
  gone: boolean;
  text: string;
}>;

/** What went with the scan, after "Scan 22 deleted". */
const MODEL_TEXT: Readonly<Record<string, string>> = {
  deleted: ", with its measurements and 3D model.",
  none: ", with its measurements. It had no 3D model.",
  shared: ", with its measurements. Its 3D model stays, because another scan uses it.",
};

/** What a delete here does not reach, in one line. */
export const scanDeleteLimits = (fromScanner: boolean): string =>
  fromScanner
    ? "The scanner keeps its own copy, and backups or chats may still have numbers from it."
    : "The file you imported isn't changed, and backups or chats may still have numbers from it.";

/**
 * How long Undo lasts (`UndoButton`), and what ends it sooner: moving on inside
 * the app. Closing the tab does not delete (infrastructure/ui-kit/soft-delete.ts).
 */
export const SCAN_DELETE_UNDO =
  "You can undo this for five seconds. Opening another scan or page deletes this scan right away.";

const FAILURES: Readonly<Record<string, string>> = {
  "model-left": "its 3D model couldn't be removed. Try again.",
  changed: "it was saved again at the same moment. Try again.",
};

const field = (body: unknown, key: string): unknown =>
  body && typeof body === "object" ? Reflect.get(body, key) : undefined;

/** Never throws; every answer names the scan, for a person who has moved on to another. */
export const deleteStoredScan = async (
  subjectId: string,
  viatarId: number,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = fetch,
): Promise<ScanDeleteOutcome> => {
  const scan = `Scan ${viatarId}`;
  const kept = (why: string) => ({
    gone: false,
    text: `${scan} wasn't deleted, because ${why}`,
  });
  // Said wherever the answer does not tell: the scan may be gone.
  const unknown = {
    gone: false,
    text: `We couldn't tell whether scan ${viatarId} was deleted. Reload the page to check.`,
  };
  const partly = `Only the 3D model of scan ${viatarId} was deleted. Its measurements are still here. Try again.`;
  let response: Response;
  try {
    response = await fetcher(
      `/api/vitronic/subjects/${encodeURIComponent(subjectId)}/scans/${viatarId}`,
      { method: "DELETE" },
    );
  } catch {
    return unknown;
  }
  const body: unknown = await response.json().catch(() => null);
  // Only the app's own answer counts, never a bare status (delete-scan-handler.ts).
  if (response.ok && field(body, "ok") === true) {
    const what = MODEL_TEXT[String(field(body, "model"))];
    return { gone: true, text: `${scan} deleted${what ?? "."}` };
  }
  if (response.status === 423)
    return kept("your data is locked. Reload the page and unlock it.");
  const reason = field(body, "reason");
  if (response.ok || typeof reason !== "string") return unknown;
  if (reason === "not-found")
    return { gone: true, text: `${scan} isn't stored here any more.` };
  if (reason === "model-only") return { gone: false, text: partly };
  const why = FAILURES[reason];
  return why ? kept(why) : { gone: false, text: `${scan} wasn't deleted. Try again.` };
};
