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
            <AreaIcon area={area} className="size-8" />
            <span className="text-foreground mt-auto pt-4 font-medium">
              {AREA_NAME[area]}
            </span>
            {reading ? (
              <>
                <span className="text-foreground font-display text-xl leading-tight tabular-nums">
                  {reading.text}
                </span>
                <span className="text-muted-foreground text-caption mt-2">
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
