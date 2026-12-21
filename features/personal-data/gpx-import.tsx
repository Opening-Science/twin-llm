"use client";

import { useState } from "react";

import { Button } from "@/infrastructure/ui-kit/button";
import { Field } from "@/infrastructure/ui-kit/field";
import type { RouteSubject } from "@/infrastructure/personal-routes";
import { MAX_FILE_BYTES } from "@/packages/personal-data/limits";

import { byteSizeLabel, countLabel } from "./import-labels";
import { IMPORT_MESSAGES } from "./import-messages";
import type { ReviewPayload, SavePayload } from "./import-routes";

/**
 * GPX routes on Customize · Data: one or more files at once, for yourself or
 * one of your scan subjects. Each file is reviewed by the server (tracks,
 * dates, distance; never where), then Save stores each one as its own
 * dataset, so any one can be deleted later. Nothing is stored before Save.
 */

type Reviewed = Extract<ReviewPayload, { ok: true }>;

type FileReview = Readonly<{
  file: File;
  result:
    Readonly<{ ok: true; reviewed: Reviewed }> | Readonly<{ ok: false; error: string }>;
}>;

type Step =
  | Readonly<{ step: "choose"; error: string | null }>
  | Readonly<{ step: "reading"; done: number; of: number }>
  | Readonly<{ step: "review"; files: readonly FileReview[]; error: string | null }>
  | Readonly<{ step: "saving"; files: readonly FileReview[]; done: number }>;

const post = async <T,>(
  url: string,
  body: FormData,
): Promise<T | { ok: false; error: string }> => {
  try {
    return (await (await fetch(url, { method: "POST", body })).json()) as T;
  } catch {
    return { ok: false, error: IMPORT_MESSAGES.failed };
  }
};

const stem = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
};

/** Files that can be saved: reviewed, not imported before, with a route in them. */
const savable = (files: readonly FileReview[]) =>
  files.flatMap((entry) =>
    entry.result.ok &&
    entry.result.reviewed.duplicateOf === null &&
    entry.result.reviewed.review.counts.routes > 0
      ? [{ file: entry.file, reviewed: entry.result.reviewed }]
      : [],
  );

const lineFor = (entry: FileReview): string => {
  if (!entry.result.ok) return entry.result.error;
  const { review, duplicateOf } = entry.result.reviewed;
  if (duplicateOf !== null) return `Already imported as “${duplicateOf.name}”.`;
  const range = review.dateRange;
  const days =
    range === null
      ? ""
      : range.first.slice(0, 10) === range.last.slice(0, 10)
        ? `, ${range.first.slice(0, 10)}`
        : `, ${range.first.slice(0, 10)} to ${range.last.slice(0, 10)}`;
  return `${countLabel(review.counts.routes, "route", "routes")}, ${review.counts.routeKm.toFixed(1)} km${days}`;
};

export const GpxImport = ({
  subjects,
  onSaved,
  onCancel,
}: Readonly<{
  subjects: readonly RouteSubject[];
  onSaved: (message: string) => void;
  onCancel: () => void;
}>) => {
  const [files, setFiles] = useState<readonly File[]>([]);
  const [subject, setSubject] = useState("");
  const [state, setState] = useState<Step>({ step: "choose", error: null });

  const review = async () => {
    if (files.length === 0) {
      setState({ step: "choose", error: IMPORT_MESSAGES.noFile });
      return;
    }
    if (files.some((file) => file.size > MAX_FILE_BYTES)) {
      setState({ step: "choose", error: IMPORT_MESSAGES.tooLarge });
      return;
    }
    const reviewed: FileReview[] = [];
    for (const file of files) {
      setState({ step: "reading", done: reviewed.length, of: files.length });
      const body = new FormData();
      body.set("kind", "gpx");
      body.set("file", file);
      const payload = await post<ReviewPayload>("/api/personal-data/review", body);
      reviewed.push({
        file,
        result: payload.ok
          ? { ok: true, reviewed: payload }
          : { ok: false, error: payload.error },
      });
    }
    setState({ step: "review", files: reviewed, error: null });
  };

  const save = async (reviewed: readonly FileReview[]) => {
    const ready = savable(reviewed);
    let routes = 0;
    for (const [index, entry] of ready.entries()) {
      setState({ step: "saving", files: reviewed, done: index });
      const body = new FormData();
      body.set("kind", "gpx");
      body.set("file", entry.file);
      body.set("sha256", entry.reviewed.review.sha256);
      body.set("name", stem(entry.file.name));
      body.set("subject", subject);
      const payload = await post<SavePayload>("/api/personal-data/datasets", body);
      if (!payload.ok) {
        setState({
          step: "review",
          files: reviewed,
          error: `${entry.file.name}: ${payload.error}${
            index > 0
              ? ` The ${countLabel(index, "file", "files")} before it were saved.`
              : ""
          }`,
        });
        return;
      }
      routes += entry.reviewed.review.counts.routes;
    }
    const whose = subjects.find((each) => each.id === subject)?.label;
    onSaved(
      `Saved ${countLabel(routes, "route", "routes")}${whose === undefined ? "" : ` for ${whose}`}.`,
    );
  };

  if (state.step === "review" || state.step === "saving") {
    const ready = savable(state.files);
    const routes = ready.reduce(
      (sum, entry) => sum + entry.reviewed.review.counts.routes,
      0,
    );
    const saving = state.step === "saving";
    return (
      <div className="mt-4">
        <h4 className="text-sm font-medium">Review before saving</h4>
        <p className="text-muted-foreground mt-1 text-sm">
          Nothing is stored until you press Save. Only latitude, longitude and time are
          kept, and routes show only on Twin Recap&apos;s Where you moved card.
        </p>
        <ul className="mt-3 grid gap-2 text-sm">
          {state.files.map((entry) => (
            <li
              key={`${entry.file.name}-${String(entry.file.lastModified)}`}
              className="border-border rounded-lg border px-3 py-2"
            >
              <span className="block break-all">{entry.file.name}</span>
              <span
                className={
                  entry.result.ok && entry.result.reviewed.duplicateOf === null
                    ? "text-muted-foreground block text-xs"
                    : "text-destructive block text-xs"
                }
              >
                {lineFor(entry)}
              </span>
            </li>
          ))}
        </ul>
        {state.step === "review" && state.error !== null && (
          <p role="alert" className="text-destructive mt-3 text-sm">
            {state.error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          <Button
            variant="primary"
            disabled={saving || ready.length === 0}
            onClick={() => void save(state.files)}
          >
            {saving
              ? `Saving ${String(state.done + 1)} of ${String(ready.length)}…`
              : `Save ${countLabel(routes, "route", "routes")}`}
          </Button>
          <Button disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  const reading = state.step === "reading";
  const bytes = files.reduce((sum, file) => sum + file.size, 0);
  return (
    <div className="mt-4 grid gap-4">
      <Field
        label="GPX files"
        type="file"
        accept=".gpx,application/gpx+xml,application/xml,text/xml"
        multiple
        disabled={reading}
        hint="One or more recorded walks, up to 50 MB each. Read on this machine; nothing is stored before you review them."
        error={state.step === "choose" ? (state.error ?? undefined) : undefined}
        onChange={(event) => setFiles([...(event.target.files ?? [])])}
      />
      <Field
        as="select"
        label="Whose walks"
        className="max-w-sm"
        value={subject}
        disabled={reading}
        hint={
          subjects.length === 0
            ? "Yours. Scan subjects you add are offered here too."
            : "Yours, or one of your scan subjects'."
        }
        onChange={(event) => setSubject(event.target.value)}
      >
        <option value="">You</option>
        {subjects.map((each) => (
          <option key={each.id} value={each.id}>
            {each.label}
          </option>
        ))}
      </Field>
      {reading && (
        <div role="status" className="flex items-center gap-3 text-sm">
          <progress
            aria-label="Reading the files"
            value={state.done}
            max={state.of}
            className="h-1.5 w-40"
          />
          <span className="text-muted-foreground">
            Reading {String(state.done + 1)} of {String(state.of)} ({byteSizeLabel(bytes)}
            )…
          </span>
        </div>
      )}
      <div className="flex gap-3">
        <Button variant="primary" disabled={reading} onClick={() => void review()}>
          Review
        </Button>
        <Button disabled={reading} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
};
