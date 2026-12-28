import {
  TWIN_FOCUS_ORGANS,
  twinFocus,
  type TwinFocusOrgan,
} from "@/packages/anatomy/twin-focus";

import { isAbsent, type ScanOrgan } from "./manifest";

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
