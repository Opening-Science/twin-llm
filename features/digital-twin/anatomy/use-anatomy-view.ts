"use client";

import { useCallback, useEffect, useReducer, useState } from "react";

import {
  DEMO_BODY_IDS,
  isDemoBodyId,
  type DemoBodyId,
} from "@/packages/anatomy/demo-bodies";
import { ATLAS_IDS, isAtlasId, type AtlasId } from "@/packages/anatomy/manifest";

import { anatomyReducer, initialAnatomyState, type AnatomyLoad } from "./anatomy-state";
import { parseSkeletonStatus, type SkeletonInstalled } from "./female-skeleton";
import {
  parseFittedDefault,
  parseFittedStatus,
  type FittedInstalled,
} from "./fitted-option";
import { parseCtReferenceStatus } from "./ct-reference";
import { type SweepShows } from "./sweep-step";

type StatusRow = { readonly id?: unknown; readonly installed?: unknown };

export const parseAnatomyStatus = (value: unknown): Record<AtlasId, boolean> | null => {
  if (!value || typeof value !== "object") return null;
  const rows: unknown = (value as { atlases?: unknown }).atlases;
  if (!Array.isArray(rows)) return null;
  const installed = Object.fromEntries(ATLAS_IDS.map((id) => [id, false])) as Record<
    AtlasId,
    boolean
  >;
  for (const row of rows as readonly unknown[]) {
    if (!row || typeof row !== "object") continue;
    const { id, installed: present } = row as StatusRow;
    if (isAtlasId(id) && present === true) installed[id] = true;
  }
  return installed;
};

/** Which demo bodies have a baked rigged variant; all false for an older or odd body. */
export const parseRiggedStatus = (value: unknown): Record<DemoBodyId, boolean> => {
  const rigged = Object.fromEntries(DEMO_BODY_IDS.map((id) => [id, false])) as Record<
    DemoBodyId,
    boolean
  >;
  const rows: unknown =
    value && typeof value === "object"
      ? (value as { riggedBodies?: unknown }).riggedBodies
      : null;
  if (!Array.isArray(rows)) return rigged;
  for (const row of rows as readonly unknown[]) {
    if (!row || typeof row !== "object") continue;
    const { id, installed: present } = row as StatusRow;
    if (isDemoBodyId(id) && present === true) rigged[id] = true;
  }
  return rigged;
};

/** How long the 3D view waits for the anatomy status before using the static demo body. */
export const ANATOMY_STATUS_TIMEOUT_MS = 5000;

/**
 * The anatomy status, or null when it fails, is not OK, or does not answer
 * within `timeoutMs`: a hung status never leaves the 3D view loading.
 */
export const fetchAnatomyStatus = async (
  fetchStatus: (signal: AbortSignal) => Promise<Response> = (signal) =>
    fetch("/api/anatomy/status", { signal }),
  timeoutMs: number = ANATOMY_STATUS_TIMEOUT_MS,
  outer?: AbortSignal,
): Promise<unknown> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  outer?.addEventListener("abort", abort);
  const timer = setTimeout(abort, timeoutMs);
  try {
    const response = await fetchStatus(controller.signal);
    return response.ok ? ((await response.json()) as unknown) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", abort);
  }
};

/**
 * Anatomy UI state plus which atlases and rigged demo bodies are installed
 * (fetched once, skipped in previews). `rigged` stays null until the status
 * answers, so the demo body is not loaded twice; a failed or hung status
 * (after `ANATOMY_STATUS_TIMEOUT_MS`) counts as none, so the static body loads.
 */
export const useAnatomyView = (enabled: boolean) => {
  const [state, dispatch] = useReducer(anatomyReducer, initialAnatomyState);
  const [rigged, setRigged] = useState<Record<DemoBodyId, boolean> | null>(null);
  const [fitted, setFitted] = useState<FittedInstalled | null>(null);
  const [skeletons, setSkeletons] = useState<SkeletonInstalled | null>(null);
  const [ctReference, setCtReference] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const unmounted = new AbortController();
    void fetchAnatomyStatus(undefined, undefined, unmounted.signal).then(
      (value: unknown) => {
        if (unmounted.signal.aborted) return;
        setRigged(parseRiggedStatus(value));
        setFitted(parseFittedStatus(value));
        setSkeletons(parseSkeletonStatus(value));
        setCtReference(parseCtReferenceStatus(value));
        // ANATOMY_FITTED_ATLAS starts "Fit atlas to body" on; the toggle is
        // not shown before the status answers, so this never undoes a choice.
        if (parseFittedDefault(value)) dispatch({ type: "fitAtlas", on: true });
        // A missing atlas should not leave the slider stuck when another one is
        // here; the reducer keeps the status, so a later body sex can use it.
        dispatch({ type: "installed", installed: parseAnatomyStatus(value) });
      },
    );
    return () => unmounted.abort();
  }, [enabled]);

  const onLoad = useCallback((load: AnatomyLoad) => dispatch({ type: "load", load }), []);
  const onSweepShows = useCallback(
    (shows: SweepShows) => dispatch({ type: "drawn", atlas: shows !== "body" }),
    [],
  );

  return {
    state,
    dispatch,
    installed: state.installed,
    rigged,
    fitted,
    skeletons,
    /** The pinned s0859 build is here, for the female demo's CT reference view. */
    ctReference,
    onLoad,
    onSweepShows,
  };
};
