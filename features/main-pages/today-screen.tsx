import type { ReactNode } from "react";

import type { AreaReading } from "./area";
import { TODAY_COPY, TODAY_ROWS } from "./main-pages-copy";
import { PlaceList } from "./place-list";
import { type NotLinked, TodayHero } from "./today-hero";

const Part = ({
  id,
  title,
  children,
}: Readonly<{ id: string; title: string; children: ReactNode }>) => (
  <section aria-labelledby={id} className="flex flex-col gap-4">
    <h2 id={id} className="font-display text-2xl leading-tight tracking-tight">
      {title}
    </h2>
    {children}
  </section>
);

/**
 * Today: the body and the newest readings on top, then the person's own charts,
 * and apart from them the synthetic example day, so neither reads as the
 * other. With nothing linked there are no charts, and the top says how to link
 * a wearable. The route hands the parts in, so this folder imports no other
 * feature.
 */
export const TodayScreen = ({
  twin,
  newest,
  synthetic,
  today,
  notLinked,
  readings,
  exampleDay,
}: Readonly<{
  twin: ReactNode;
  newest: readonly AreaReading[];
  /** The newest readings are the synthetic person's, and the page says so. */
  synthetic: boolean;
  today: string;
  notLinked: NotLinked | null;
  /** Null with no wearable linked. */
  readings: ReactNode | null;
  exampleDay: ReactNode;
}>) => (
  <div className="page-wide flex flex-col gap-10">
    <TodayHero
      twin={twin}
      readings={newest}
      synthetic={synthetic}
      today={today}
      notLinked={notLinked}
    />
    {readings === null ? null : (
      <Part id="today-readings" title={TODAY_COPY.readings}>
        {readings}
      </Part>
    )}
    <Part id="today-replay" title={TODAY_COPY.replay}>
      <PlaceList label={TODAY_COPY.replay} rows={TODAY_ROWS} />
    </Part>
    <Part id="today-example" title={TODAY_COPY.exampleDay}>
      {exampleDay}
    </Part>
  </div>
);
