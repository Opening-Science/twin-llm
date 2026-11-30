"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { DigitalTwinTabs, YOUR_DAY_PATH } from "./digital-twin-tabs";
import { backToTenDaysHref, FROM_TEN_DAYS, pickDay } from "./ten-days/ten-days-links";
import { PAGE_TITLE, YOUR_TEN_DAYS_COPY } from "./twin-page-copy";

type DemoDays = Readonly<{ dates: readonly string[]; fallback: string }>;

function BackToTenDays({ dates, fallback }: DemoDays) {
  const search = useSearchParams();
  const from = search.getAll("from");
  if (from.length !== 1 || from[0] !== FROM_TEN_DAYS) return null;
  const date = search.getAll("date");
  return (
    <Link
      href={backToTenDaysHref(
        pickDay(date.length === 1 ? date[0] : undefined, dates, fallback),
      )}
      className="quiet-link"
    >
      <span aria-hidden="true">← </span>
      {YOUR_TEN_DAYS_COPY.backToTenDays}
    </Link>
  );
}

export const DigitalTwinFrame = ({
  children,
  demoDays,
}: Readonly<{ children: ReactNode; demoDays?: DemoDays }>) => {
  const pathname = usePathname();
  const isYourDay = pathname === YOUR_DAY_PATH;
  return (
    <div className="page-extra-wide">
      <header className="twin-header">
        <h1 className="text-display">{PAGE_TITLE}</h1>
        <DigitalTwinTabs pathname={pathname} />
        {isYourDay && demoDays && (
          <Suspense fallback={null}>
            <BackToTenDays {...demoDays} />
          </Suspense>
        )}
      </header>
      {children}
    </div>
  );
};

export const DigitalTwinPlaceholder = ({ title }: Readonly<{ title: string }>) => (
  <section className="surface mt-6 px-4 py-5">
    <h2 className="font-display text-2xl tracking-tight">{title}</h2>
    <p className="text-muted-foreground mt-2 text-sm">This view is not yet available.</p>
  </section>
);
