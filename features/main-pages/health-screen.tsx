import { HEALTH_COPY, healthRows } from "./main-pages-copy";
import { PlaceList } from "./place-list";

/** Health: one row for each place a person's data is in, or comes from. */
export const HealthScreen = ({ scansOff }: Readonly<{ scansOff: boolean }>) => (
  <div className="page-reading page-stack">
    <header className="flex flex-col gap-2">
      <h1 className="text-display">{HEALTH_COPY.title}</h1>
      <p className="text-muted-foreground leading-relaxed">{HEALTH_COPY.line}</p>
    </header>
    <PlaceList label={HEALTH_COPY.places} rows={healthRows(scansOff)} />
  </div>
);
