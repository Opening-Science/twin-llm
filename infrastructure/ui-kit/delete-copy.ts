import type { SoftDeletePhase } from "./soft-delete";

/**
 * The words around a five-second Undo delete of one note, skill or body scan. Unlike a
 * thread, the item stays in view during the window: only its button turns
 * into Undo, so nothing looks deleted and then comes back. "Note deleted."
 * is said only once the server has confirmed it.
 */
export type DeleteCopy = Readonly<{
  /** The button before it is pressed: "Delete note". */
  label: string;
  /** For the live region while Undo is offered: "This note will be deleted." */
  pending: string;
  /** Once the server has confirmed: "Note deleted." */
  done: string;
  /** When the server could not delete it. */
  failed: string;
}>;

export const deleteCopy = (noun: "note" | "skill" | "scan"): DeleteCopy => ({
  label: `Delete ${noun}`,
  pending: `This ${noun} will be deleted.`,
  done: `${noun.charAt(0).toUpperCase()}${noun.slice(1)} deleted.`,
  failed: `This ${noun} could not be deleted. Try again.`,
});

/** What the item shows in each phase of its delete. */
export type DeleteView = "item" | "deleting" | "deleted";

export const deleteView = (phase: SoftDeletePhase): DeleteView =>
  phase === "deleted" ? "deleted" : phase === "deleting" ? "deleting" : "item";

/**
 * Whether saving must wait: once Delete is pressed, a save could close or
 * reload the page, which would finish the delete under the person's hands.
 */
export const deleteLocksSave = (phase: SoftDeletePhase): boolean =>
  phase === "pending" || phase === "deleting" || phase === "deleted";

/** What a delete action answers: done, or the sentence to show. */
export type DeleteResult =
  Readonly<{ ok: true }> | Readonly<{ ok: false; message: string }>;
