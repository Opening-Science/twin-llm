import Link from "next/link";

import { buttonClassName } from "@/infrastructure/ui-kit/button";

import { RECAP_COPY as COPY } from "./recap-copy";

/** The Twin Recap button on the digital twin page's header line (#1018). */
export const RecapOpen = () => (
  <Link
    href="/digital-twin/recap?period=7d"
    className={buttonClassName({
      variant: "primary",
      size: "sm",
      className: "recap-open",
    })}
    title={COPY.openNote}
  >
    <span aria-hidden="true" className="recap-open-dot" />
    {COPY.open}
  </Link>
);
