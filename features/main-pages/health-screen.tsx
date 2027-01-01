import type { AreaReading } from "./area";
import { AreaTiles } from "./area-tiles";
import { HEALTH_COPY, healthRows } from "./main-pages-copy";
import { PlaceList } from "./place-list";

/** Health: the newest value of each kind, then each place a person's data is in. */
export const HealthScreen = ({
  readings,
  scansOff,
}: Readonly<{ readings: readonly AreaReading[]; scansOff: boolean }>) => (
  <div className="health-page">
    <div className="page-wide page-stack">
      <header className="flex flex-col gap-2">
        <h1 className="text-display">{HEALTH_COPY.title}</h1>
        <p className="text-muted-foreground leading-relaxed">{HEALTH_COPY.line}</p>
      </header>
      <AreaTiles readings={readings} />
      <PlaceList label={HEALTH_COPY.places} rows={healthRows(scansOff)} />
    </div>
  </div>
);
