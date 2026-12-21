"use client";

import Link from "next/link";

import { buttonClassName } from "@/infrastructure/ui-kit/button";

import { useTwinPerson } from "../twin-person-selection";

import { RECAP_COPY as COPY } from "./recap-copy";

/** The Recap of the person picked on the twin page, or your own when none is. */
export const recapHref = (subjectId?: string) =>
  `/digital-twin/recap?${new URLSearchParams(
    subjectId ? { subject: subjectId, period: "7d" } : { period: "7d" },
  ).toString()}`;

/**
 * The Twin Recap button on the digital twin page's header line (#1018): the
 * site's primary button, a 44 px tap target with a play mark, before Twin
 * Replay at the line's end. It opens the Recap of the person picked on the
 * twin page.
 */
export const RecapOpen = () => {
  const subjectId = useTwinPerson()?.subjectId;
  return (
    <Link
      href={recapHref(subjectId)}
      className={buttonClassName({
        variant: "primary",
        size: "md",
        className: "twin-header-button",
      })}
      title={COPY.openNote}
    >
      <svg
        viewBox="0 0 16 16"
        aria-hidden="true"
        className="size-4 shrink-0 fill-current"
      >
        <path d="M5 3.5v9l7.5-4.5z" />
      </svg>
      {COPY.open}
    </Link>
  );
};
