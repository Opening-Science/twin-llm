import Link from "next/link";
import { Fragment } from "react";

import { BackLink } from "@/infrastructure/ui-kit/back-link";
import { buttonClassName } from "@/infrastructure/ui-kit/button";
import { Card } from "@/infrastructure/ui-kit/card";
import { BRAIN_ATTRIBUTION } from "@/packages/anatomy/brain";
import { ATLASES, type AtlasId } from "@/packages/anatomy/manifest";

import { ANATOMY_CHANGES_NOTE } from "../anatomy/anatomy-copy";
import { YOUR_TWIN_PATH } from "../digital-twin-paths";
import {
  type BrainRegionsView,
  isHiddenArea,
  isInnerArea,
  regionLabels,
  unnamedRegions,
} from "./brain-areas";
import { DEEP_BRAIN, isDeepPartPage } from "./brain-inside";
import { AreaList, AreasDrawnProvider } from "./organ-areas";
import { OrganDataPanel, OrganDataView } from "./organ-data-panel";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import { organLabels } from "./organ-labels";
import { type OrganPageLink, type OrganPageModel } from "./organ-page";
import { OrganPersonChip, OrganPersonProvider } from "./organ-person";
import { OrganStage } from "./organ-stage";

const COPY = ORGAN_PAGE_COPY;

/** Links to other organs' pages, as a row of pills under one small label. */
const LinkRow = ({
  label,
  links,
}: Readonly<{ label: string; links: readonly OrganPageLink[] }>) =>
  links.length === 0 ? null : (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="text-muted-foreground text-sm">{label}</span>
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={buttonClassName({ variant: "pill" })}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );

/**
 * An organ's own page (redesign step 4, #1336): the way back to Body, the
 * organ's name as the title, the organ alone in 3D on the left two thirds and
 * a panel on the right third; on a phone the picture is on top and the panel
 * below. The panel has "Your data" for the organ, then lists what the picture
 * draws, says that it is reference anatomy and credits the atlas. In synthetic
 * mode the header and "Your data" name the same synthetic person; on a
 * person's own install no person is read, and "Your data" says that their own
 * values are not on the page yet.
 */
export const OrganScreen = ({
  model,
  atlasId,
  demoPerson,
  regions = null,
}: Readonly<{
  model: OrganPageModel;
  atlasId: AtlasId;
  /** Synthetic mode: the page is about a synthetic person, the only kind it knows yet. */
  demoPerson: boolean;
  /** The file of the brain's regions, where it is installed: whole, or one area of it. */
  regions?: BrainRegionsView | null;
}>) => {
  const atlas = ATLASES[atlasId];
  const organ = model.title.toLowerCase();
  const area = regions?.area ?? null;
  const screen = (
    <div className="flex flex-col gap-6 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <BackLink href={model.parent?.href ?? YOUR_TWIN_PATH}>
            {model.parent?.label ?? COPY.back}
          </BackLink>
          <h1 className="text-display">{model.title}</h1>
        </div>
        {demoPerson ? <OrganPersonChip /> : null}
      </header>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-2">
          <OrganStage
            atlasId={atlasId}
            title={model.title}
            page={model}
            labels={area ? regionLabels(model.parts) : organLabels(model.parts)}
            regions={regions}
          />
          <LinkRow label={COPY.nearby} links={model.nearby} />
        </div>
        <aside className="flex min-w-0 flex-col gap-3">
          {demoPerson ? (
            <OrganDataPanel page={model} organ={organ} />
          ) : (
            <OrganDataView state={{ kind: "own" }} organ={organ} />
          )}
          <Card as="section" className="flex flex-col gap-3">
            <h2 className="text-base font-medium">{COPY.inPicture}</h2>
            <ul className="divide-border flex flex-col divide-y text-sm">
              {model.parts.map((part, index) => (
                <Fragment key={part.group}>
                  <li className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    {part.href === null ? (
                      <span>{part.label}</span>
                    ) : (
                      <Link href={part.href} className="underline underline-offset-2">
                        {part.label}
                      </Link>
                    )}
                    {part.count > 1 ? (
                      <span className="text-muted-foreground text-caption">
                        {COPY.pieces(part.count)}
                      </span>
                    ) : null}
                  </li>
                  {index === 0 ? <AreaList links={regions?.links ?? []} /> : null}
                </Fragment>
              ))}
            </ul>
            <LinkRow label={COPY.sides} links={model.sides} />
            <p className="text-sm">{COPY.reference(organ)}</p>
            {area ? (
              <p className="text-muted-foreground text-caption">
                {area === DEEP_BRAIN ? `${COPY.insideNote} ` : null}
                {isHiddenArea(area) ? `${COPY.hiddenAreaNotes[area]} ` : null}
                {isInnerArea(area) ? `${COPY.innerAreaNotes[area]} ` : null}
                {isDeepPartPage(area) && COPY.deepPartNotes[area] !== null
                  ? `${COPY.deepPartNotes[area]} `
                  : null}
                {COPY.oneHalf} {COPY.mirrorNote} {COPY.areasNote}
                {unnamedRegions(area) > 0
                  ? ` ${COPY.unnamed(unnamedRegions(area))}`
                  : null}
              </p>
            ) : null}
            <p className="text-muted-foreground text-caption">
              {area
                ? BRAIN_ATTRIBUTION
                : `${atlas.name}. ${atlas.attribution} ${ANATOMY_CHANGES_NOTE}`}{" "}
              <a
                href={atlas.licenceUrl}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                {COPY.licence}
              </a>
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
  // One read of the synthetic people serves the header and the panel.
  return (
    <AreasDrawnProvider>
      {demoPerson ? <OrganPersonProvider>{screen}</OrganPersonProvider> : screen}
    </AreasDrawnProvider>
  );
};
