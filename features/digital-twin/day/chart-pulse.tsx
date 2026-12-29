"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";

import { CardPulse } from "@/infrastructure/charts/kit";

import { useReplayAnimatingCharts, useReplayPlaying } from "../replay/replay-provider";

type Pulses = Readonly<{
  animating: ReadonlySet<string>;
  /** A card's charts when they are not its own id: a range card's single-day charts. */
  cardCharts: ReadonlyMap<string, readonly string[]>;
  playing: boolean;
}>;

const NONE: Pulses = { animating: new Set(), cardCharts: new Map(), playing: false };
const ChartPulseContext = createContext<Pulses>(NONE);

/**
 * Inside a ReplayProvider: which charts are animating the Atlas now (glow or
 * organ effects), for `ChartPulse`, and whether the replay runs. The value
 * changes only when one of those does, so only the cards' dots re-render, at
 * cue boundaries and on play or pause.
 */
export function ChartPulseScope({
  cardCharts,
  children,
}: Readonly<{
  cardCharts: ReadonlyMap<string, readonly string[]>;
  children: ReactNode;
}>) {
  const animating = useReplayAnimatingCharts();
  const playing = useReplayPlaying();
  const value = useMemo(
    () => ({ animating, cardCharts, playing }),
    [animating, cardCharts, playing],
  );
  return (
    <ChartPulseContext.Provider value={value}>{children}</ChartPulseContext.Provider>
  );
}

/**
 * A chart's card: its header dot pulses while the chart's effects show on the
 * Atlas, and holds still, halo and all, while the replay is paused.
 */
export function ChartPulse({
  id,
  children,
}: Readonly<{ id: string; children: ReactNode }>) {
  const { animating, cardCharts, playing } = useContext(ChartPulseContext);
  const on = (cardCharts.get(id) ?? [id]).some((chart) => animating.has(chart));
  return (
    <CardPulse on={on} still={!playing}>
      {children}
    </CardPulse>
  );
}
