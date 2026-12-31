"use client";

import { UndoButton } from "@/infrastructure/ui-kit/undo-button";
import { useSoftDelete } from "@/infrastructure/ui-kit/use-soft-delete";

import {
  deleteStoredScan,
  SCAN_DELETE,
  scanDeleteLimits,
  type ScanDeleteOutcome,
} from "./scan-delete";

/**
 * Deletes the scan on screen, with five seconds of Undo. The scan stays in
 * view until the server has answered. Mount it with a key per scan: picking
 * another scan inside the five seconds deletes this one then, and `onDone`
 * still hears how it went.
 */
export const ScanDeleteButton = ({
  subjectId,
  viatarId,
  fromScanner,
  disabled,
  onDone,
}: Readonly<{
  subjectId: string;
  viatarId: number;
  fromScanner: boolean;
  disabled: boolean;
  onDone: (outcome: ScanDeleteOutcome) => void;
}>) => {
  const removal = useSoftDelete(async () => {
    const outcome = await deleteStoredScan(subjectId, viatarId);
    onDone(outcome);
    return outcome.gone ? null : outcome.text;
  });
  const { phase, controls } = removal;
  return (
    <>
      <UndoButton
        label={phase === "deleting" ? "Deleting…" : SCAN_DELETE.label}
        actedText={SCAN_DELETE.pending}
        disabled={disabled || phase === "deleting" || phase === "deleted"}
        onAct={controls.act}
        onUndo={controls.undo}
        onExpire={controls.expire}
      />
      {phase === "pending" ? (
        <p className="text-muted-foreground basis-full text-xs">
          {SCAN_DELETE.pending} {scanDeleteLimits(fromScanner)}
        </p>
      ) : null}
    </>
  );
};
