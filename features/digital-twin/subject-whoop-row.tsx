"use client";

import { useEffect, useState } from "react";

import { Button, buttonClassName } from "@/infrastructure/ui-kit/button";
import { ConfirmStep } from "@/infrastructure/ui-kit/confirm-step";
import {
  UNLINK_CANCEL,
  UNLINK_CONFIRM,
  unlinkOtherQuestion,
} from "@/infrastructure/unlink-copy";

/**
 * Link, sync and unlink the Whoop of a scan subject who is not Self. The
 * person signs in to Whoop themselves; their readings are kept apart from
 * the owner's and never reach the owner's chat. `onChanged` tells the twin
 * to read their vitals again.
 */

type Status = Readonly<{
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

export const SubjectWhoopRow = ({
  subjectId,
  label,
  onChanged,
}: Readonly<{ subjectId: string; label: string; onChanged: () => void }>) => {
  const base = `/api/vitronic/subjects/${encodeURIComponent(subjectId)}/whoop`;
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reads, setReads] = useState(0);
  // Unlinking deletes their synced data for good, so it asks first.
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch(base)
      .then(async (response) => (response.ok ? response.json() : null))
      .then((body: unknown) => {
        if (!cancelled) setStatus(isStatus(body) ? body : null);
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [base, reads]);

  const run = (request: Promise<Response>) => {
    setBusy(true);
    setFailed(false);
    void request
      .then((response) => {
        if (!response.ok) setFailed(true);
      })
      .catch(() => setFailed(true))
      .finally(() => {
        setBusy(false);
        setConfirming(false);
        setReads((n) => n + 1);
        onChanged();
      });
  };

  if (status === null) return null;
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
          <Button
            disabled={busy}
            onClick={() => run(fetch(`${base}/sync`, { method: "POST", body: "{}" }))}
          >
            Sync Whoop
          </Button>
          <Button disabled={busy || confirming} onClick={() => setConfirming(true)}>
            Unlink Whoop
          </Button>
          {confirming ? (
            <div className="basis-full">
              <ConfirmStep
                text={unlinkOtherQuestion(label)}
                confirmLabel={UNLINK_CONFIRM}
                cancelLabel={UNLINK_CANCEL}
                busy={busy}
                onConfirm={() => run(fetch(base, { method: "DELETE" }))}
                onCancel={() => setConfirming(false)}
              />
            </div>
          ) : null}
        </>
      ) : (
        <>
          <a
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
      {failed ? (
        <span role="status" className="text-muted-foreground text-xs">
          Whoop did not answer. Try again.
        </span>
      ) : null}
    </div>
  );
};
