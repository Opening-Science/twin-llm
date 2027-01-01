import Link from "next/link";

import { Sparkline } from "@/infrastructure/charts/kit";
import { formatDate } from "@/infrastructure/format-measure";

import {
  AREA_NAME,
  AREA_TEXT,
  AreaIcon,
  AREAS,
  type AreaReading,
  measureWords,
} from "./area";
import { HEALTH_COPY } from "./main-pages-copy";

/** Fewer days show as stray dots, such as a weight once a week; the phone apps keep the same minimum. */
const MIN_LINE_DAYS = 3;

const hasLine = (days: readonly (number | null)[]): boolean =>
  days.filter((value) => value !== null).length >= MIN_LINE_DAYS;

/**
 * One tile for each kind of data: its icon in the kind's colour, its name and
 * the newest value, with what was measured, when and by which wearable. The
 * kit's small line (C19) shows the days up to it, in the tile's colour. A tile
 * with a value opens the charts on Today; one without says so and opens the
 * place to link a wearable.
 */
export const AreaTiles = ({
  readings,
}: Readonly<{ readings: readonly AreaReading[] }>) => (
  <ul
    aria-label={HEALTH_COPY.tiles}
    className="area-tiles grid grid-cols-2 gap-4 lg:grid-cols-4"
  >
    {AREAS.map((area) => {
      const reading = readings.find((each) => each.area === area);
      return (
        <li key={area}>
          <Link
            href={reading ? "/today" : "/customize/connectors"}
            className={`area-tile surface hover:bg-muted flex h-full min-h-40 flex-col p-5 ${AREA_TEXT[area]}`}
          >
            <span className="flex items-start justify-between gap-2">
              <AreaIcon area={area} className="size-8" />
              {reading?.days && hasLine(reading.days) ? (
                <Sparkline values={reading.days} />
              ) : null}
            </span>
            <span className="text-foreground mt-6 font-medium">{AREA_NAME[area]}</span>
            {reading ? (
              <>
                <span className="text-foreground font-display text-xl leading-tight tabular-nums">
                  {reading.text}
                </span>
                <span className="text-muted-foreground text-caption mt-2">
                  {measureWords(reading) ? (
                    <span className="block">{measureWords(reading)}</span>
                  ) : null}
                  {`${formatDate(reading.date)} · ${reading.source}`}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground text-sm">{HEALTH_COPY.noValue}</span>
            )}
          </Link>
        </li>
      );
    })}
  </ul>
);
