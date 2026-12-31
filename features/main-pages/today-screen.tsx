import type { ReactNode } from "react";

import { TODAY_COPY, TODAY_ROWS } from "./main-pages-copy";
import { PlaceList } from "./place-list";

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
 * Today: the person's own readings first, and apart from them the synthetic
 * example day, so neither reads as the other. The route hands both in, so
 * this folder imports no other feature.
 */
export const TodayScreen = ({
  readings,
  exampleDay,
}: Readonly<{ readings: ReactNode; exampleDay: ReactNode }>) => (
  <div className="page-wide page-stack">
    <h1 className="text-display">{TODAY_COPY.title}</h1>
    <Part id="today-readings" title={TODAY_COPY.readings}>
      {readings}
    </Part>
    <Part id="today-replay" title={TODAY_COPY.replay}>
      <PlaceList label={TODAY_COPY.replay} rows={TODAY_ROWS} />
    </Part>
    <Part id="today-example" title={TODAY_COPY.exampleDay}>
      {exampleDay}
    </Part>
  </div>
);
