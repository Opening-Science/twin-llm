import Link from "next/link";

import type { HealthMap } from "@/packages/health-map/shape";

import { cardPick, HEALTH_MAP_HREF, SYNTHETIC_NOTE } from "./map-screen-model";

/**
 * The dashboard's health map card: one thing worth looking at, a link
 * waiting for the person first, and the way into the map.
 */
export const HealthMapCard = ({ map }: Readonly<{ map: HealthMap }>) => {
  const pick = cardPick(map);
  return (
    <Link href={pick?.href ?? HEALTH_MAP_HREF} className="health-map-card surface">
      <span className="block leading-snug font-medium">
        {pick?.title ?? "Open the map of what the twin knows"}
      </span>
      {pick === null ? null : (
        <span className="text-muted-foreground block text-sm leading-relaxed">
          {pick.line}
        </span>
      )}
      <span className="text-muted-foreground block text-xs">{SYNTHETIC_NOTE}</span>
    </Link>
  );
};
