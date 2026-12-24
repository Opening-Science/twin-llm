"use client";

import { History, X } from "lucide-react";
import Link from "next/link";

import { buttonClassName } from "@/infrastructure/ui-kit/button";

import { YOUR_TWIN_PATH } from "./digital-twin-paths";
import { replayHref } from "./picked-person";
import { useTwinPerson } from "./twin-person-selection";
import { TWIN_REPLAY_COPY as COPY } from "./twin-page-copy";

/**
 * Opens Twin Replay (Your Day) beside Twin Recap, for the person picked on
 * Your Twin as Recap's button does, and closes it back to Your Twin from the
 * same place. Keeps the scroll position so the shared 3D stage does not jump.
 */
export const TwinReplayToggle = ({ open }: Readonly<{ open: boolean }>) => {
  const subjectId = useTwinPerson()?.subjectId;
  return (
    <Link
      href={open ? YOUR_TWIN_PATH : replayHref(subjectId)}
      prefetch={false}
      scroll={false}
      className={buttonClassName({
        variant: "secondary",
        size: "md",
        className: "twin-header-button bg-background",
      })}
      title={open ? COPY.closeNote : COPY.openNote}
    >
      {open ? (
        <X aria-hidden="true" className="size-4 shrink-0" />
      ) : (
        <History aria-hidden="true" className="size-4 shrink-0" />
      )}
      <span className="twin-header-label">{open ? COPY.close : COPY.open}</span>
    </Link>
  );
};
