"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";

import type { TwinNote } from "@/infrastructure/twin-notes";
import { Button } from "@/infrastructure/ui-kit/button";
import {
  deleteCopy,
  deleteLocksSave,
  deleteView,
} from "@/infrastructure/ui-kit/delete-copy";
import { DeletedLine } from "@/infrastructure/ui-kit/deleted-line";
import { UndoButton } from "@/infrastructure/ui-kit/undo-button";
import { useSoftDelete } from "@/infrastructure/ui-kit/use-soft-delete";

import { permitLabel } from "./compact-state";
import { editNote, type NoteFormState, removeNote } from "./note-actions";
import { NoteFields } from "./note-fields";

/**
 * One saved note on Customize · Memory (#43): every part editable, saved
 * with Save changes, or deleted with five seconds of Undo. The note stays in
 * view while Undo is offered; "Note deleted." replaces it only once the
 * server has confirmed. The permit and data mode it was saved under are shown
 * and never change.
 */

const COPY = deleteCopy("note");

const START: NoteFormState = { message: null, saved: false };

export const NoteEditor = ({
  note,
  savedOn,
}: Readonly<{ note: TwinNote; savedOn: string }>) => {
  const [state, action, pending] = useActionState(editNote, START);
  const router = useRouter();
  // Left inside the window: whatever page is open now reads its lists again,
  // so a refused delete shows the item there and a done one drops it.
  const refreshAfterLeave = () => router.refresh();
  const removal = useSoftDelete(async () => {
    const result = await removeNote(note.id);
    return result.ok ? null : result.message;
  }, refreshAfterLeave);
  const view = deleteView(removal.phase);
  if (view === "deleted") {
    return (
      <DeletedLine as="li" className="surface text-muted-foreground p-4 text-sm">
        {COPY.done}
      </DeletedLine>
    );
  }
  return (
    <li className="surface flex flex-col gap-3 p-4">
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="id" value={note.id} />
        <NoteFields note={note} />
        <p className="text-muted-foreground text-xs">
          Saved {savedOn}. {permitLabel(note.permit)}
        </p>
        {state.message ? (
          <p
            role={state.saved ? "status" : "alert"}
            className={state.saved ? "text-sm" : "text-destructive text-sm"}
          >
            {state.message}
          </p>
        ) : null}
        {removal.error === null ? null : (
          <p role="alert" className="text-destructive text-sm">
            {removal.error}
          </p>
        )}
        <div className="flex gap-2">
          <Button
            type="submit"
            variant="primary"
            disabled={pending || deleteLocksSave(removal.phase)}
          >
            {pending ? "Saving…" : "Save changes"}
          </Button>
          <UndoButton
            variant="ghost"
            label={COPY.label}
            actedText={COPY.pending}
            onAct={removal.controls.act}
            onUndo={removal.controls.undo}
            onExpire={removal.controls.expire}
            disabled={view === "deleting"}
          />
        </div>
      </form>
    </li>
  );
};
