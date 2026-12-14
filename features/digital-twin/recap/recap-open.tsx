import Link from "next/link";

import { buttonClassName } from "@/infrastructure/ui-kit/button";

import { RECAP_COPY as COPY } from "./recap-copy";

/**
 * The Twin Recap button on the digital twin page's header line (#1018): the
 * site's primary button, a 44 px tap target with a play mark, before Twin
 * Replay at the line's end.
 */
export const RecapOpen = () => (
  <Link
    href="/digital-twin/recap?period=7d"
    className={buttonClassName({
      variant: "primary",
      size: "md",
      className: "twin-header-button",
    })}
    title={COPY.openNote}
  >
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0 fill-current">
      <path d="M5 3.5v9l7.5-4.5z" />
    </svg>
    {COPY.open}
  </Link>
);
