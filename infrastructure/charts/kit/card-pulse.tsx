"use client";

import { createContext, type ReactNode, useContext } from "react";

import { cn } from "@/infrastructure/ui";

type Pulse = "off" | "on" | "still";
const CardPulseContext = createContext<Pulse>("off");

/**
 * Marks the cards inside as driving an animation shown elsewhere, such as an
 * effect on an anatomy view: their header dot pulses while `on`. With reduced
 * motion the dot is ringed instead, so the link stays without movement. With
 * `still` (the animation is paused) the dot keeps its halo and holds still.
 */
export const CardPulse = ({
  on,
  still = false,
  children,
}: Readonly<{ on: boolean; still?: boolean; children: ReactNode }>) => (
  <CardPulseContext.Provider value={on ? (still ? "still" : "on") : "off"}>
    {children}
  </CardPulseContext.Provider>
);

/**
 * A card's header dot, in the colour `className` gives it; it pulses inside
 * an on `CardPulse`, over a steady soft halo so it reads as on between pulses.
 */
export const CardDot = ({ className }: Readonly<{ className?: string }>) => {
  const pulse = useContext(CardPulseContext);
  return (
    <span
      aria-hidden="true"
      data-pulse={pulse === "off" ? undefined : pulse}
      className={cn(
        "relative inline-block size-3 shrink-0 rounded-full bg-current",
        pulse !== "off" &&
          "motion-reduce:ring-offset-card motion-safe:ring-4 motion-safe:ring-current/30 motion-reduce:ring-2 motion-reduce:ring-current/50 motion-reduce:ring-offset-2",
        className,
      )}
    >
      {pulse === "on" && (
        <span className="absolute inset-0 rounded-full bg-current opacity-75 motion-safe:animate-ping motion-reduce:hidden" />
      )}
    </span>
  );
};
