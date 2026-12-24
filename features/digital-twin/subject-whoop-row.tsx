"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

import { Button, buttonClassName } from "@/infrastructure/ui-kit/button";
import { ConfirmStep } from "@/infrastructure/ui-kit/confirm-step";
import { focusIfFree } from "@/infrastructure/ui-kit/focus-free";
import {
  UNLINK_CANCEL,
  UNLINK_CONFIRM,
  unlinkOtherFailed,
  unlinkOtherQuestion,
} from "@/infrastructure/unlink-copy";

/**
 * Link, sync and unlink the Whoop of a scan subject who is not Self. The
 * person signs in to Whoop themselves; their readings are kept apart from
 * the owner's and never reach the owner's chat. `onChanged` tells the twin
 * to read their vitals again.
 */

export type Status = Readonly<{
  configured: boolean;
  connected: boolean;
  lastSyncAt: string | null;
}>;

const isStatus = (body: unknown): body is Status =>
  typeof body === "object" &&
  body !== null &&
  typeof Reflect.get(body, "configured") === "boolean" &&
  typeof Reflect.get(body, "connected") === "boolean";

const synced = (at: string | null) =>
  at ? `Last synced ${new Date(at).toLocaleString()}.` : "Not synced yet.";

/**
 * The status once a request has answered. A worked unlink is not linked any
 * more, even if the next status read fails (a locked vault, say): the data
 * is gone, so the row must not keep saying "linked".
 */
export const statusAfter = (
  status: Status | null,
  kind: "sync" | "unlink",
  ok: boolean,
): Status | null =>
  status !== null && kind === "unlink" && ok ? { ...status, connected: false } : status;

/** Which request last failed, so the row says the right sentence. */
export type WhoopFailure = "sync" | "unlink" | null;

/**
 * The row as drawn, from its state alone, so it can be rendered in a test.
 * A failed unlink keeps the row linked and says so in the chip's pattern.
 */
export const SubjectWhoopView = ({
  subjectId,
  label,
  status,
  busy,
  confirming,
  failure,
  unlinkButton,
  linkButton,
  onSync,
  onAskUnlink,
  onConfirmUnlink,
  onCancelUnlink,
}: Readonly<{
  subjectId: string;
  label: string;
  status: Status;
  busy: boolean;
  confirming: boolean;
  failure: WhoopFailure;
  unlinkButton?: RefObject<HTMLButtonElement | null>;
  linkButton?: RefObject<HTMLAnchorElement | null>;
  onSync: () => void;
  onAskUnlink: () => void;
  onConfirmUnlink: () => void;
  onCancelUnlink: () => void;
}>) => {
  if (!status.configured) {
    return (
      <p className="text-muted-foreground mt-2 text-xs">
        Whoop is not set up on this machine.
      </p>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {status.connected ? (
        <>
          <span className="text-muted-foreground text-xs">
            {label}&rsquo;s Whoop is linked. {synced(status.lastSyncAt)}
          </span>
          <Button disabled={busy} onClick={onSync}>
            Sync Whoop
          </Button>
          <Button ref={unlinkButton} disabled={busy || confirming} onClick={onAskUnlink}>
            Unlink Whoop
          </Button>
          {confirming ? (
            <div className="basis-full">
              <ConfirmStep
                text={unlinkOtherQuestion(label)}
                confirmLabel={UNLINK_CONFIRM}
                cancelLabel={UNLINK_CANCEL}
                destroys
                busy={busy}
                returnFocus={unlinkButton}
                onConfirm={onConfirmUnlink}
                onCancel={onCancelUnlink}
              />
            </div>
          ) : null}
        </>
      ) : (
        <>
          <a
            ref={linkButton}
            className={buttonClassName({})}
            href={`/api/whoop/authorize?subject=${encodeURIComponent(subjectId)}`}
          >
            Link {label}&rsquo;s Whoop
          </a>
          <span className="text-muted-foreground text-xs">
            {label} signs in to Whoop on the next page.
          </span>
        </>
      )}
      {failure === null ? null : (
        <span role="status" className="text-muted-foreground basis-full text-xs">
          {failure === "unlink"
            ? unlinkOtherFailed(label)
            : "Whoop did not answer. Try again."}
        </span>
      )}
    </div>
  );
};

export const SubjectWhoopRow = ({
  subjectId,
  label,
  onChanged,
}: Readonly<{ subjectId: string; label: string; onChanged: () => void }>) => {
  const base = `/api/vitronic/subjects/${encodeURIComponent(subjectId)}/whoop`;
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<WhoopFailure>(null);
  const [reads, setReads] = useState(0);
  // Unlinking deletes their synced data for good, so it asks first.
  const [confirming, setConfirming] = useState(false);
  const unlinkButton = useRef<HTMLButtonElement>(null);
  const linkButton = useRef<HTMLAnchorElement>(null);
  const answered = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void fetch(base)
      .then(async (response) => (response.ok ? response.json() : null))
      .then((body: unknown) => {
        // A status that can't be read (a locked vault, say) keeps the last
        // one, so the row and its failure line stay in view.
        if (!cancelled && isStatus(body)) setStatus(body);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [base, reads]);

  // After an unlink's answer, focus stays in the row: on Link when it
  // worked, on Unlink again when it failed.
  useEffect(() => {
    if (!answered.current || busy || status === null) return;
    answered.current = false;
    focusIfFree(status.connected ? unlinkButton.current : linkButton.current);
  }, [busy, status]);

  const run = (request: () => Promise<Response>, kind: Exclude<WhoopFailure, null>) => {
    setBusy(true);
    setFailure(null);
    void request()
      .then((response) => response.ok)
      .catch(() => false)
      .then((ok) => {
        if (!ok) setFailure(kind);
        setStatus((current) => statusAfter(current, kind, ok));
        answered.current = kind === "unlink";
        setBusy(false);
        setConfirming(false);
        setReads((n) => n + 1);
        onChanged();
      });
  };

  if (status === null) return null;
  return (
    <SubjectWhoopView
      subjectId={subjectId}
      label={label}
      status={status}
      busy={busy}
      confirming={confirming}
      failure={failure}
      unlinkButton={unlinkButton}
      linkButton={linkButton}
      onSync={() =>
        run(() => fetch(`${base}/sync`, { method: "POST", body: "{}" }), "sync")
      }
      onAskUnlink={() => setConfirming(true)}
      onConfirmUnlink={() => run(() => fetch(base, { method: "DELETE" }), "unlink")}
      onCancelUnlink={() => setConfirming(false)}
    />
  );
};
