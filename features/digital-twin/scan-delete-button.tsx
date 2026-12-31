"use client";

import type { SoftDeletePhase } from "@/infrastructure/ui-kit/soft-delete";
import { UndoButton } from "@/infrastructure/ui-kit/undo-button";
import { useSoftDelete } from "@/infrastructure/ui-kit/use-soft-delete";

import {
  deleteStoredScan,
  SCAN_DELETE,
  SCAN_DELETE_ON_LEAVE,
  scanDeleteLimits,
  type ScanDeleteOutcome,
} from "./scan-delete";

/** While Undo is offered the button must work, whatever else the page is doing. */
export const scanDeleteDisabled = (phase: SoftDeletePhase, pageBusy: boolean): boolean =>
  phase === "pending" ? false : pageBusy || phase === "deleting" || phase === "deleted";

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
  onBusy,
  onDone,
}: Readonly<{
  subjectId: string;
  viatarId: number;
  fromScanner: boolean;
  /** Holds back the first press only: a running Undo can always be pressed. */
  disabled: boolean;
  /** True from the press until Undo or the answer: syncing waits meanwhile. */
  onBusy: (busy: boolean) => void;
  onDone: (outcome: ScanDeleteOutcome) => void;
}>) => {
  const removal = useSoftDelete(async () => {
    const outcome = await deleteStoredScan(subjectId, viatarId);
    onBusy(false);
    onDone(outcome);
    return outcome.gone ? null : outcome.text;
  });
  const { phase, controls } = removal;
  return (
    <>
      <UndoButton
        label={phase === "deleting" ? "Deleting…" : SCAN_DELETE.label}
        actedText={SCAN_DELETE.pending}
        disabled={scanDeleteDisabled(phase, disabled)}
        onAct={() => {
          onBusy(true);
          controls.act();
        }}
        onUndo={() => {
          onBusy(false);
          controls.undo();
        }}
        onExpire={controls.expire}
      />
      {phase === "pending" ? (
        <p className="text-muted-foreground basis-full text-xs">
          {SCAN_DELETE.pending} {SCAN_DELETE_ON_LEAVE} {scanDeleteLimits(fromScanner)}
        </p>
      ) : null}
    </>
  );
};
