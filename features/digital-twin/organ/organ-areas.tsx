"use client";

import { createContext, type ReactNode, useContext, useMemo, useState } from "react";

import { BRAIN_ATTRIBUTION } from "@/packages/anatomy/brain";
import { BRAIN_AREAS } from "@/packages/anatomy/brain-regions";

import { NAMED_AREAS } from "./brain-pieces";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";

type AreasDrawn = Readonly<{ drawn: boolean; setDrawn: (drawn: boolean) => void }>;

const AreasDrawnContext = createContext<AreasDrawn>({
  drawn: false,
  setDrawn: () => undefined,
});

/**
 * Whether the picture draws the organ in its areas now. The picture says so and
 * the list beside it reads it, so the list never names an area the picture does
 * not show: while the regions load, or where they are not installed.
 */
export const AreasDrawnProvider = ({ children }: Readonly<{ children: ReactNode }>) => {
  const [drawn, setDrawn] = useState(false);
  const value = useMemo(() => ({ drawn, setDrawn }), [drawn]);
  return (
    <AreasDrawnContext.Provider value={value}>{children}</AreasDrawnContext.Provider>
  );
};

export const useAreasDrawn = (): AreasDrawn => useContext(AreasDrawnContext);

export const AreaListView = ({ drawn }: Readonly<{ drawn: boolean }>) =>
  drawn ? (
    <li className="flex flex-col gap-2 py-2 first:pt-0 last:pb-0">
      <ul aria-label={ORGAN_PAGE_COPY.areas} className="flex flex-col gap-1 pl-4">
        {NAMED_AREAS.map((area) => (
          <li key={area}>{BRAIN_AREAS[area]}</li>
        ))}
      </ul>
      <p className="text-muted-foreground text-caption">
        {ORGAN_PAGE_COPY.areasNote} {BRAIN_ATTRIBUTION}
      </p>
    </li>
  ) : null;

/** The brain's areas in "In this picture", under the brain, once they are drawn. */
export const AreaList = () => <AreaListView drawn={useAreasDrawn().drawn} />;
