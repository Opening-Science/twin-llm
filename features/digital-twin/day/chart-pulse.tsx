"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";

import { CardPulse } from "@/infrastructure/charts/kit";

import { useReplayAnimatingCharts } from "../replay/replay-provider";

type Pulses = Readonly<{
  animating: ReadonlySet<string>;
  /** A card's charts when they are not its own id: a range card's single-day charts. */
  cardCharts: ReadonlyMap<string, readonly string[]>;
}>;

const NONE: Pulses = { animating: new Set(), cardCharts: new Map() };
const ChartPulseContext = createContext<Pulses>(NONE);

/**
 * Inside a ReplayProvider: which charts are animating the Atlas now (glow or
 * organ effects), for `ChartPulse`. The value changes only when that set does,
 * so only the cards' dots re-render, at cue boundaries.
 */
export function ChartPulseScope({
  cardCharts,
  children,
}: Readonly<{
  cardCharts: ReadonlyMap<string, readonly string[]>;
  children: ReactNode;
}>) {
  const animating = useReplayAnimatingCharts();
  const value = useMemo(() => ({ animating, cardCharts }), [animating, cardCharts]);
  return (
    <ChartPulseContext.Provider value={value}>{children}</ChartPulseContext.Provider>
  );
}

/** A chart's card: its header dot pulses while the chart's effects show on the Atlas. */
export function ChartPulse({
  id,
  children,
}: Readonly<{ id: string; children: ReactNode }>) {
  const { animating, cardCharts } = useContext(ChartPulseContext);
  const on = (cardCharts.get(id) ?? [id]).some((chart) => animating.has(chart));
  return <CardPulse on={on}>{children}</CardPulse>;
}
