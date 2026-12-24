"use client";

import { useRouter } from "next/navigation";

import { BackLink } from "@/infrastructure/ui-kit/back-link";
import {
  type DeleteResult,
  deleteCopy,
  deleteLocksSave,
  deleteView,
} from "@/infrastructure/ui-kit/delete-copy";
import { DeletedLine } from "@/infrastructure/ui-kit/deleted-line";
import { UndoButton } from "@/infrastructure/ui-kit/undo-button";
import { useSoftDelete } from "@/infrastructure/ui-kit/use-soft-delete";

import { OwnSkillHeader } from "./own-skill-header";
import { SkillForm } from "./skill-form";
import type { UserSkillRow } from "./user-skill";

const COPY = deleteCopy("skill");

/**
 * Your own skill's page: its header and form, and Delete with five seconds of
 * Undo. The skill stays in view while Undo is offered; "Skill deleted."
 * replaces the page only once the server has confirmed. Going to another page
 * inside the window finishes the delete; closing the tab deletes nothing.
 */
export const OwnSkillEditor = ({
  skill,
  deleteAction,
}: Readonly<{
  skill: UserSkillRow;
  deleteAction: (id: string) => Promise<DeleteResult>;
}>) => {
  const router = useRouter();
  // Left inside the window: whatever page is open now reads its lists again,
  // so a refused delete shows the item there and a done one drops it.
  const refreshAfterLeave = () => router.refresh();
  const removal = useSoftDelete(async () => {
    const result = await deleteAction(skill.id);
    return result.ok ? null : result.message;
  }, refreshAfterLeave);
  const view = deleteView(removal.phase);
  if (view === "deleted") {
    return (
      <div className="mb-6">
        <BackLink href="/customize">Skills</BackLink>
        <DeletedLine className="mt-3 text-sm">{COPY.done}</DeletedLine>
      </div>
    );
  }
  return (
    <>
      <OwnSkillHeader
        skill={skill}
        deleteControl={
          <UndoButton
            variant="ghost"
            className="text-destructive"
            label={COPY.label}
            actedText={COPY.pending}
            onAct={removal.controls.act}
            onUndo={removal.controls.undo}
            onExpire={removal.controls.expire}
            disabled={view === "deleting"}
          />
        }
      />
      {removal.error === null ? null : (
        <p role="alert" className="text-destructive mb-4 text-sm">
          {removal.error}
        </p>
      )}
      <SkillForm skill={skill} locked={deleteLocksSave(removal.phase)} />
    </>
  );
};
