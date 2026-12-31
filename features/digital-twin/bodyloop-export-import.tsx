"use client";

import { Upload } from "lucide-react";
import { useId, useRef, useState } from "react";

import { buttonClassName } from "@/infrastructure/ui-kit/button";
import { pairExportFiles, readExportZip } from "@/packages/vitronic/bodyloop-export";

import { EXPORT_IMPORT_COPY as COPY } from "./body-twin-copy";

type Row = Readonly<{
  name: string;
  state: "sending" | "stored" | "failed";
  note?: string;
}>;

const stem = (name: string) => name.replace(/\.[^.]+$/, "");

/** What the route says went wrong, or a plain fallback. */
const errorOf = async (response: Response): Promise<string> => {
  const body: unknown = await response.json().catch(() => null);
  const error =
    body && typeof body === "object" ? (body as { error?: unknown }).error : null;
  return typeof error === "string" ? error : COPY.failed;
};

/**
 * Imports scans from a BodyLoop file export into one subject: pick each scan's
 * `.glb` and `.zip` (`01_Scan.glb` with `01_Scan.zip`). Each pair is sent on
 * its own through this browser's open session; the zip is opened here and only
 * the scan's ids, time and measurements leave it, never the person's record.
 */
export function BodyLoopExportImport({
  subjectId,
  onImported,
  disabled = false,
}: Readonly<{ subjectId: string; onImported: () => void; disabled?: boolean }>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<readonly Row[]>([]);
  const [busy, setBusy] = useState(false);

  const importFiles = async (files: readonly File[]) => {
    const { pairs, unpaired } = pairExportFiles(files);
    const start: Row[] = [
      ...pairs.map(({ zip }) => ({ name: stem(zip.name), state: "sending" as const })),
      ...unpaired.map(({ name }) => ({
        name,
        state: "failed" as const,
        note: COPY.unpaired,
      })),
    ];
    setRows(start);
    if (pairs.length === 0) return;
    setBusy(true);
    let stored = 0;
    for (const [index, { zip, glb }] of pairs.entries()) {
      const settle = (row: Omit<Row, "name">) =>
        setRows((current) =>
          current.map((one, at) => (at === index ? { ...one, ...row } : one)),
        );
      try {
        const { scan, measurements } = readExportZip(
          new Uint8Array(await zip.arrayBuffer()),
        );
        const form = new FormData();
        form.set("scan", JSON.stringify(scan));
        form.set("measurements", JSON.stringify(measurements));
        form.set("glb", glb, "scan.glb");
        const response = await fetch(
          `/api/vitronic/subjects/${encodeURIComponent(subjectId)}/import`,
          { method: "POST", body: form },
        );
        if (response.ok) {
          stored += 1;
          settle({ state: "stored" });
        } else {
          settle({ state: "failed", note: await errorOf(response) });
        }
      } catch {
        settle({ state: "failed", note: COPY.unreadable });
      }
    }
    setBusy(false);
    if (stored > 0) onImported();
  };

  return (
    <div className="mt-3">
      <input
        ref={input}
        id={id}
        type="file"
        multiple
        accept=".glb,.zip"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const picker = event.currentTarget;
          const files = [...(picker.files ?? [])];
          // Cleared, so picking the same files again imports them again.
          picker.value = "";
          if (files.length > 0) void importFiles(files);
        }}
      />
      <button
        type="button"
        disabled={busy || disabled}
        aria-describedby={`${id}-hint`}
        onClick={() => input.current?.click()}
        className={buttonClassName({ className: "gap-2" })}
      >
        <Upload aria-hidden="true" className="size-4" />
        {busy ? COPY.importing : COPY.open}
      </button>
      <p id={`${id}-hint`} className="text-muted-foreground mt-1 text-xs">
        {COPY.hint}
      </p>
      {rows.length > 0 ? (
        <ul aria-live="polite" className="mt-2 space-y-0.5 text-xs">
          {rows.map((row) => (
            <li key={row.name}>
              <span className="font-medium">{row.name}</span>
              {": "}
              {row.state === "sending"
                ? COPY.sending
                : row.state === "stored"
                  ? COPY.stored
                  : row.note}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
