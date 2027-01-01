import { z } from "zod";

/**
 * Twin Recap's saved and shared pictures in the disclosure ledger (#140,
 * docs/privacy-design.md 2.5). A card or poster is drawn in the browser, so
 * the browser asks the server to write the entry first; only then is the
 * file saved or the share sheet opened. The request says what kind of
 * picture it is and its size: no number, no name, no card title.
 */

export const recapPictureSchema = z.strictObject({
  picture: z.enum(["card", "poster"]),
  way: z.enum(["save", "share"]),
  /** False with "Hide numbers" on. */
  numbers: z.boolean(),
  /** True when the card's picture is a recorded walk (its ends cut). */
  route: z.boolean(),
  /** True on the recap of someone else (`?subject=`); never who. */
  otherPerson: z.boolean(),
  bytes: z
    .number()
    .int()
    .positive()
    .max(50 * 1024 * 1024),
});

export type RecapPicture = z.infer<typeof recapPictureSchema>;
export type RecapPictureKind = Omit<RecapPicture, "way" | "bytes">;

type Ask = (init: RequestInit) => Promise<Response>;

const askServer: Ask = (init) => fetch("/api/digital-twin/recap/pictures", init);

/** The app's own server answers in milliseconds; a stuck one must not hold the button. */
const RECORD_WAIT_MS = 10_000;

/** Rejects unless the server says the entry is written. */
export const recordPicture = async (
  picture: RecapPicture,
  ask: Ask = askServer,
): Promise<void> => {
  const response = await ask({
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(picture),
    signal: AbortSignal.timeout(RECORD_WAIT_MS),
  });
  if (response.status !== 204) throw new Error("The picture was not recorded.");
};

/** Writes the entry, then saves the file. False: there was no picture to save. */
export const savePicture = async (
  file: File | null,
  record: (bytes: number) => Promise<void>,
  download: (file: File) => void,
): Promise<boolean> => {
  if (file === null) return false;
  await record(file.size);
  download(file);
  return true;
};

/** `again`: nothing was shared, and the next tap can work. */
export type ShareResult = "shared" | "closed" | "failed" | "again" | "busy";

const errorNamed = (error: unknown, name: string): boolean =>
  error instanceof DOMException && error.name === name;

/**
 * Writes the entry, then opens the share sheet. A browser may refuse the
 * sheet because the tap is too long ago once the entry is written; the entry
 * then counts for the next tap on the same picture, which opens it at once.
 * One share at a time.
 */
export const createPictureShare = () => {
  let busy = false;
  let recorded: File | null = null;
  return async (
    file: File,
    record: (bytes: number) => Promise<void>,
    open: (file: File) => Promise<void>,
  ): Promise<ShareResult> => {
    if (busy) return "busy";
    busy = true;
    const secondTap = recorded === file;
    try {
      if (recorded !== file) {
        recorded = null;
        try {
          await record(file.size);
        } catch {
          return "again";
        }
        recorded = file;
      }
      await open(file);
      recorded = null;
      return "shared";
    } catch (error) {
      if (errorNamed(error, "NotAllowedError") && !secondTap) return "again";
      recorded = null;
      // Closing the share sheet is a choice, not a failure.
      return errorNamed(error, "AbortError") ? "closed" : "failed";
    } finally {
      busy = false;
    }
  };
};
