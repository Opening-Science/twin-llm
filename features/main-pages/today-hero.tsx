import Link from "next/link";
import type { ReactNode } from "react";

import { formatDate } from "@/infrastructure/format-measure";
import { buttonClassName } from "@/infrastructure/ui-kit/button";
import { StatusBadge } from "@/infrastructure/ui-kit/status-badge";

import {
  AREA_NAME,
  AREA_TEXT,
  AreaIcon,
  type AreaReading,
  HEART_WORDS,
  measureWords,
} from "./area";
import { nightLabel, SYNTHETIC_DATA, TODAY_COPY, wokeOn } from "./main-pages-copy";

/** What to say, and where to go, while no wearable is linked. */
export type NotLinked = Readonly<{
  text: string;
  link: Readonly<{ label: string; href: string }> | null;
}>;

/**
 * The top of Today: the slowly turning body, the newest readings in circles
 * and last night's sleep in large type. A circle is always whole: it marks
 * the kind of data and never fills like a score. With no readings there are
 * no circles and no numbers; with nothing linked it says how to link one. Dark in both
 * themes, like the stage the body stands on.
 */
export const TodayHero = ({
  twin,
  readings,
  synthetic,
  today,
  notLinked,
}: Readonly<{
  twin: ReactNode;
  readings: readonly AreaReading[];
  synthetic: boolean;
  today: string;
  notLinked: NotLinked | null;
}>) => {
  const sleep = readings.find(({ area }) => area === "sleep");
  return (
    <section aria-labelledby="today-title" className="today-hero dark">
      {twin}
      <div className="today-hero-words">
        <h1 id="today-title" className="text-display">
          {TODAY_COPY.title}
        </h1>
        <p className="mt-2 flex flex-wrap items-center gap-4 text-sm">
          {formatDate(today)}
          {synthetic ? (
            <StatusBadge tone="neutral" className="text-foreground">
              {SYNTHETIC_DATA}
            </StatusBadge>
          ) : null}
        </p>
        {readings.length > 0 ? (
          <ul aria-label={TODAY_COPY.newest} className="today-hero-readings">
            {readings.map((reading) => {
              const { area, short, text, measure, date, source } = reading;
              return (
                <li key={area} className="flex min-w-0 flex-col items-center gap-2">
                  <span className={`today-hero-reading ${AREA_TEXT[area]}`}>
                    <AreaIcon area={area} className="size-4" />
                    <span
                      aria-hidden="true"
                      className="today-hero-reading-value text-foreground text-lg leading-tight font-medium tabular-nums"
                    >
                      {short}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-caption w-full text-center">
                    <span className="block text-sm">{AREA_NAME[area]}</span>
                    {area === "heart" ? HEART_WORDS[measure] : null}
                    {date === today ? null : (
                      <span className="block">{formatDate(date)}</span>
                    )}
                  </span>
                  <span className="sr-only">
                    {`${AREA_NAME[area]}: ${text}. ${measureWords(reading) ?? AREA_NAME[area]}, ${formatDate(date)}, ${source}.`}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}
        <div className="mt-auto flex flex-col items-start gap-6 pt-10 pb-10">
          {sleep ? (
            <div className="today-hero-night">
              <p className="text-eyebrow">
                {nightLabel(sleep.date, today, sleep.night ?? false)}
              </p>
              <p className="today-hero-number">
                {sleep.short}
                <span className="text-muted-foreground ml-2 text-base tracking-normal">
                  {sleep.inBed ? TODAY_COPY.inBed : TODAY_COPY.asleep}
                </span>
              </p>
              <p className="text-muted-foreground text-sm">
                {wokeOn(formatDate(sleep.date), sleep.source)}
              </p>
            </div>
          ) : null}
          {notLinked && readings.length === 0 ? (
            <p className="max-w-md leading-relaxed">{notLinked.text}</p>
          ) : null}
          {notLinked?.link ? (
            <Link
              href={notLinked.link.href}
              className={buttonClassName({ variant: "primary" })}
            >
              {notLinked.link.label}
            </Link>
          ) : null}
          <Link href="/digital-twin" className="text-sm underline underline-offset-4">
            {TODAY_COPY.openBody}
          </Link>
        </div>
      </div>
    </section>
  );
};
