"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useId } from "react";

import { useReducedMotion } from "@/infrastructure/ui-kit/use-reduced-motion";

import { PAGE_TITLE, YOUR_DAY, YOUR_TWIN } from "./twin-page-copy";

export const YOUR_TWIN_PATH = "/digital-twin";
export const YOUR_DAY_PATH = "/digital-twin/your-day";
/** The last ten days as a range in Your Day; Your 10-Days became this range (#866). */
export const YOUR_TEN_DAYS_PATH = "/digital-twin/your-day?range=10";

const TABS = [
  { href: YOUR_TWIN_PATH, label: YOUR_TWIN },
  { href: YOUR_DAY_PATH, label: YOUR_DAY },
] as const;

export const DigitalTwinTabs = ({ pathname }: Readonly<{ pathname: string }>) => {
  const highlightId = useId();
  const reducedMotion = useReducedMotion();
  return (
    <motion.nav aria-label={PAGE_TITLE} className="segmented rounded-lg" layoutScroll>
      {TABS.map(({ href, label }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            prefetch={false}
            scroll={
              !(
                (pathname === YOUR_TWIN_PATH && href === YOUR_DAY_PATH) ||
                (pathname === YOUR_DAY_PATH && href === YOUR_TWIN_PATH)
              )
            }
            aria-current={active ? "page" : undefined}
            className="segmented-item relative isolate rounded-md aria-[current=page]:bg-transparent"
          >
            {active && (
              <motion.span
                aria-hidden="true"
                className="bg-muted pointer-events-none absolute inset-0 -z-10 rounded-md forced-colors:border"
                layoutId={reducedMotion ? undefined : highlightId}
                transition={{ layout: { duration: 0.22, ease: "easeOut" } }}
              />
            )}
            {label}
          </Link>
        );
      })}
    </motion.nav>
  );
};
