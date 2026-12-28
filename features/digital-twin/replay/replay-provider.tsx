"use client";

import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { type ReplayKey } from "@/packages/query-tools/replay/replay-day";

import { createAnimatingChartSelector } from "./replay-chart-pulses";
import {
  type ChartGlowCueList,
  createActiveGlowSelector,
  normalizeGlowCues,
} from "./replay-glow-cues";
import {
  type ChartOrganCueList,
  createActiveOrganSelector,
  normalizeOrganCues,
  organCueSets,
} from "./replay-organ-cues";
import {
  createReplayTransport,
  type ReplayFrameClock,
  type ReplaySpan,
} from "./replay-transport";

const browserClock: ReplayFrameClock = {
  now: () => performance.now(),
  request: (callback) => requestAnimationFrame(callback),
  cancel: (id) => cancelAnimationFrame(id),
};

const TransportContext = createContext<ReturnType<typeof createReplayTransport> | null>(
  null,
);
const NO_CUE_LISTS: readonly ChartGlowCueList[] = [];
const NO_ORGAN_CUE_LISTS: readonly ChartOrganCueList[] = [];
const GlowCueContext = createContext(NO_CUE_LISTS);
const OrganCueContext = createContext(NO_ORGAN_CUE_LISTS);

type ReplayProviderProps = Readonly<{
  selection: ReplayKey;
  /** A range of days to play through instead of the selection's one day. */
  span?: ReplaySpan;
  glowCueLists?: readonly ChartGlowCueList[];
  /** The picked charts' organ effects (`organCues`), as the glow's lists. */
  organCueLists?: readonly ChartOrganCueList[];
  children: ReactNode;
}>;

/** Mount only while Your Day is open. A new selection or span owns a fresh clock. */
export function ReplayProvider({
  selection,
  span,
  glowCueLists = NO_CUE_LISTS,
  organCueLists = NO_ORGAN_CUE_LISTS,
  children,
}: ReplayProviderProps) {
  const { subject_ref, day, time_zone } = selection;
  const first = span?.start;
  const last = span?.end;
  const transport = useMemo(
    () =>
      createReplayTransport(
        { subject_ref, day, time_zone },
        browserClock,
        first !== undefined && last !== undefined
          ? { start: first, end: last }
          : undefined,
      ),
    [subject_ref, day, time_zone, first, last],
  );
  useLayoutEffect(() => {
    const disconnect = transport.connect();
    window.addEventListener("pagehide", transport.actions.pause);
    return () => {
      window.removeEventListener("pagehide", transport.actions.pause);
      disconnect();
    };
  }, [transport]);
  return (
    <TransportContext.Provider value={transport}>
      <GlowCueContext.Provider value={glowCueLists}>
        <OrganCueContext.Provider value={organCueLists}>
          {children}
        </OrganCueContext.Provider>
      </GlowCueContext.Provider>
    </TransportContext.Provider>
  );
}

function useTransport() {
  const transport = useContext(TransportContext);
  if (transport === null) throw new Error("Replay hooks require a ReplayProvider");
  return transport;
}

export function useReplaySnapshot() {
  const transport = useTransport();
  return useSyncExternalStore(
    transport.subscribe,
    transport.getSnapshot,
    transport.getServerSnapshot,
  );
}

/** Whether the replay runs; re-renders only when it starts or stops, not at each tick. */
export function useReplayPlaying(): boolean {
  const transport = useTransport();
  return useSyncExternalStore(
    transport.subscribe,
    () => transport.getSnapshot().status === "playing",
    () => transport.getServerSnapshot().status === "playing",
  );
}

export function useReplayActions() {
  return useTransport().actions;
}

export function useReplayGlowCues() {
  const transport = useTransport();
  const lists = useContext(GlowCueContext);
  const { getSnapshot, getServerSnapshot } = useMemo(() => {
    const initial = transport.getServerSnapshot();
    const select = createActiveGlowSelector(normalizeGlowCues(lists, initial.selection));
    const serverCues = select(initial.cursorMs);
    return {
      getSnapshot: () => select(transport.getSnapshot().cursorMs),
      getServerSnapshot: () => serverCues,
    };
  }, [transport, lists]);
  return useSyncExternalStore(transport.subscribe, getSnapshot, getServerSnapshot);
}

/** The organ effects under the replay cursor; the list changes only at cue boundaries. */
export function useReplayOrganCues() {
  const transport = useTransport();
  const lists = useContext(OrganCueContext);
  const { getSnapshot, getServerSnapshot } = useMemo(() => {
    const initial = transport.getServerSnapshot();
    const select = createActiveOrganSelector(
      normalizeOrganCues(lists, initial.selection),
    );
    const serverCues = select(initial.cursorMs);
    return {
      getSnapshot: () => select(transport.getSnapshot().cursorMs),
      getServerSnapshot: () => serverCues,
    };
  }, [transport, lists]);
  return useSyncExternalStore(transport.subscribe, getSnapshot, getServerSnapshot);
}

/** Every set of organ effects the replay shows together, wherever its cursor is. */
export function useReplayOrganCueSets() {
  const transport = useTransport();
  const lists = useContext(OrganCueContext);
  return useMemo(
    () =>
      organCueSets(normalizeOrganCues(lists, transport.getServerSnapshot().selection)),
    [transport, lists],
  );
}

/**
 * The charts whose glow or organ effects show at the replay cursor, for
 * their cards' pulsing dot; a new set only when the charts in it change.
 */
export function useReplayAnimatingCharts(): ReadonlySet<string> {
  const transport = useTransport();
  const glow = useContext(GlowCueContext);
  const organ = useContext(OrganCueContext);
  const { getSnapshot, getServerSnapshot } = useMemo(() => {
    const initial = transport.getServerSnapshot();
    const select = createAnimatingChartSelector(glow, organ, initial.selection);
    const serverCharts = select(initial.cursorMs);
    return {
      getSnapshot: () => select(transport.getSnapshot().cursorMs),
      getServerSnapshot: () => serverCharts,
    };
  }, [transport, glow, organ]);
  return useSyncExternalStore(transport.subscribe, getSnapshot, getServerSnapshot);
}
