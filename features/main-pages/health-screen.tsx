import { StatusBadge } from "@/infrastructure/ui-kit/status-badge";

import type { AreaReading } from "./area";
import { AreaTiles } from "./area-tiles";
import { HEALTH_COPY, healthRows, SYNTHETIC_DATA } from "./main-pages-copy";
import { PlaceList } from "./place-list";

/** Health: the newest value of each kind, then each place a person's data is in. */
export const HealthScreen = ({
  readings,
  synthetic,
  scansOff,
}: Readonly<{
  readings: readonly AreaReading[];
  synthetic: boolean;
  scansOff: boolean;
}>) => (
  <div className="health-page">
    <div className="page-wide flex flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-display">{HEALTH_COPY.title}</h1>
        <p className="text-muted-foreground leading-relaxed">{HEALTH_COPY.line}</p>
        {synthetic ? (
          <StatusBadge tone="neutral" className="self-start">
            {SYNTHETIC_DATA}
          </StatusBadge>
        ) : null}
      </header>
      <AreaTiles readings={readings} />
      <PlaceList label={HEALTH_COPY.places} rows={healthRows(scansOff)} />
    </div>
  </div>
);
