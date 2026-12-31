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

const MODEL_TEXT: Readonly<Record<string, string>> = {
  deleted: "Its measurements and its 3D model file are gone.",
  none: "Its measurements are gone. It had no 3D model.",
  shared:
    "Its measurements are gone. The 3D model file stays, because another stored scan uses it.",
};

/** What a delete here does not reach, in one line. */
export const scanDeleteLimits = (fromScanner: boolean): string =>
  fromScanner
    ? "The scanner keeps its own copy. Backups and chats can still hold numbers from it."
    : "The file you imported is not touched. Backups and chats can still hold numbers from it.";

/** Moving on ends the five seconds (infrastructure/ui-kit/soft-delete.ts). */
export const SCAN_DELETE_ON_LEAVE = "Leaving this scan deletes it at once.";

const FAILURES: Readonly<Record<string, string>> = {
  "model-left": "Its 3D model file could not be removed. Try again.",
  changed: "It was synced at the same moment. Try again.",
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
    text: `${scan} was not deleted. ${why}`,
  });
  const partly = `Only the 3D model file of scan ${viatarId} is gone. Its measurements are still here. Try again.`;
  let response: Response;
  try {
    response = await fetcher(
      `/api/vitronic/subjects/${encodeURIComponent(subjectId)}/scans/${viatarId}`,
      { method: "DELETE" },
    );
  } catch {
    return {
      gone: false,
      text: `No answer came back. Reload the page to see whether scan ${viatarId} is still there.`,
    };
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) {
    const what = MODEL_TEXT[String(field(body, "model"))];
    return { gone: true, text: `${scan} deleted.${what ? ` ${what}` : ""}` };
  }
  if (response.status === 423)
    return kept("Your data is locked. Reload the page and unlock it.");
  if (response.status === 404)
    return { gone: true, text: `${scan} is not stored here any more.` };
  const reason = String(field(body, "reason"));
  return reason === "model-only"
    ? { gone: false, text: partly }
    : kept(FAILURES[reason] ?? "Try again.");
};
