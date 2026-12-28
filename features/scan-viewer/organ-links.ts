import {
  TWIN_FOCUS_ORGANS,
  twinFocus,
  type TwinFocusOrgan,
} from "@/packages/anatomy/twin-focus";

import { isAbsent, type ScanManifest, type ScanOrgan } from "./manifest";

/** The body page's address for each organ it can light, on the demo body. */
export type DemoOrganHrefs = Readonly<Partial<Record<TwinFocusOrgan, string>>>;

export type OrganLink = Readonly<{ organ: TwinFocusOrgan; label: string; href: string }>;

/**
 * The organs on this scan the body page can light, once each in the scan's own
 * order ("Kidneys" once for both kidneys), each with its demo-body address. An
 * organ not in the scan, one the body page does not know, or one with no
 * address gets no link. Every scan here is another person's, so the links go
 * to the demo body, never to the viewer's own.
 */
export const organLinks = (
  organs: readonly ScanOrgan[],
  hrefs: DemoOrganHrefs,
): readonly OrganLink[] => {
  const links: OrganLink[] = [];
  for (const item of organs) {
    if (isAbsent(item)) continue;
    const organ = TWIN_FOCUS_ORGANS.find((each) => each === item.twin_organ);
    const href = organ === undefined ? undefined : hrefs[organ];
    if (organ === undefined || href === undefined) continue;
    if (links.some((link) => link.organ === organ)) continue;
    links.push({ organ, label: twinFocus(organ).label, href });
  }
  return links;
};

/**
 * The 3D view built from one scan: which scan, in a manifest's own words for its
 * source, and the view's address for each organ it can turn to. Null where the
 * build is not installed.
 */
export type ScanIn3d = Readonly<{
  source: Readonly<{ dataset: string; subject: string }>;
  hrefs: DemoOrganHrefs;
}>;

/**
 * The organs of this scan the 3D view can turn to, each with its address there.
 * Only for the scan the view was built from: the dataset and the subject must
 * both be its own, so no other scan is ever said to be the one in 3D. None
 * where the view is not installed.
 */
export const scanIn3dLinks = (
  manifest: Pick<ScanManifest, "source" | "organs">,
  view: ScanIn3d | null,
): readonly OrganLink[] =>
  view !== null &&
  manifest.source.dataset === view.source.dataset &&
  manifest.source.subject === view.source.subject
    ? organLinks(manifest.organs, view.hrefs)
    : [];
