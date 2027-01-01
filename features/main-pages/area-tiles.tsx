import Link from "next/link";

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

/**
 * One tile for each kind of data: its icon in the kind's colour, its name and
 * the newest value, with what was measured, when and by which wearable. A tile with a value opens the charts on
 * Today; one without says so and opens the place to link a wearable.
 */
export const AreaTiles = ({
  readings,
}: Readonly<{ readings: readonly AreaReading[] }>) => (
  <ul
    aria-label={HEALTH_COPY.tiles}
    className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
  >
    {AREAS.map((area) => {
      const reading = readings.find((each) => each.area === area);
      return (
        <li key={area}>
          <Link
            href={reading ? "/today" : "/customize/connectors"}
            className="surface hover:bg-muted flex h-full min-h-36 flex-col p-4"
          >
            <AreaIcon area={area} className={`size-8 ${AREA_TEXT[area]}`} />
            <span className="mt-auto pt-4 font-medium">{AREA_NAME[area]}</span>
            {reading ? (
              <>
                <span className="font-display text-xl leading-tight tabular-nums">
                  {reading.text}
                </span>
                <span className="text-muted-foreground text-caption mt-1">
                  {[measureWords(reading), formatDate(reading.date), reading.source]
                    .filter(Boolean)
                    .join(" · ")}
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
