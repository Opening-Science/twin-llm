"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";

import { RECAP_COPY, type RecapCopy, recapCopy, type RecapViewer } from "./recap-copy";

/**
 * The words of the recap on screen, for whoever it is about (recap-copy).
 * The story sets it from `recap.viewer`; anything drawn outside a story
 * reads your own recap's words.
 */
const RecapCopyContext = createContext<RecapCopy>(RECAP_COPY);

export const RecapCopyProvider = ({
  viewer,
  children,
}: Readonly<{ viewer: RecapViewer; children: ReactNode }>) => {
  const kind = viewer.kind;
  const name = viewer.kind === "subject" ? viewer.name : null;
  const copy = useMemo(
    () => recapCopy(kind === "own" ? { kind } : { kind, name }),
    [kind, name],
  );
  return <RecapCopyContext value={copy}>{children}</RecapCopyContext>;
};

export const useRecapCopy = (): RecapCopy => useContext(RecapCopyContext);
