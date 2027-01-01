import Link from "next/link";

import { ChevronIcon } from "@/infrastructure/ui-kit/icons";

import type { PlaceRow } from "./main-pages-copy";
import { PlaceIcon } from "./place-icon";

/** Places as a list of full-width rows, each one link and at least 44 px high. */
export const PlaceList = ({
  label,
  rows,
}: Readonly<{ label: string; rows: readonly PlaceRow[] }>) => (
  <ul aria-label={label} className="surface divide-border divide-y overflow-hidden">
    {rows.map(({ title, line, href, place }) => (
      <li key={title}>
        <Link
          href={href}
          className="hover:bg-muted flex min-h-11 items-center gap-4 px-4 py-3"
        >
          {place ? <PlaceIcon place={place} /> : null}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-medium">{title}</span>
            <span className="text-muted-foreground text-sm">{line}</span>
          </span>
          <ChevronIcon className="text-muted-foreground size-4 shrink-0" />
        </Link>
      </li>
    ))}
  </ul>
);
