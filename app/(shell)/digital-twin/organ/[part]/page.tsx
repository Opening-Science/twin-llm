import { notFound } from "next/navigation";

import { ANATOMY_NOT_INSTALLED } from "@/features/digital-twin/anatomy/anatomy-copy";
import {
  brainRegionsUrl,
  firstBrainRegions,
  readAtlasParts,
} from "@/features/digital-twin/organ/atlas-parts-server";
import {
  areaPageModel,
  brainLink,
  isNamedArea,
  NAMED_AREA_NAMES,
  wholeBrainRegions,
} from "@/features/digital-twin/organ/brain-areas";
import {
  organAtlasOrder,
  organPageModel,
  organPagesNear,
  parseOrganSlug,
} from "@/features/digital-twin/organ/organ-page";
import { OrganNotFound } from "@/features/digital-twin/organ/organ-not-found";
import { ORGAN_PAGE_COPY } from "@/features/digital-twin/organ/organ-page-copy";
import { OrganScreen } from "@/features/digital-twin/organ/organ-screen";
import { dataMode } from "@/infrastructure/data-mode";
import { BackLink } from "@/infrastructure/ui-kit/back-link";
import { isAtlasId } from "@/packages/anatomy/manifest";

/** Reads which atlases are installed on every request, as the anatomy status does. */
export const dynamic = "force-dynamic";

/**
 * One organ's own page, `/digital-twin/organ/right-kidney` (#1336). The page
 * is made from the reference atlas's own list of parts, so every part an
 * installed atlas has opens; any other part says that it has no page yet, and
 * a misspelled name is asked about ("Did you mean Brain?"). `?atlas=hra-m`
 * asks for one atlas; without it, or where that atlas lacks the part, the
 * first installed atlas that has it is shown.
 *
 * The page itself reads the atlas files only, which are public reference
 * anatomy. In synthetic mode its "Your data" panel then asks for a synthetic
 * person's values, through the same audited calls as Body. A person's own
 * data is not read here, so the page is not behind the unlock screen.
 */
export default async function OrganPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ part: string }>;
  searchParams: Promise<{ atlas?: string | string[] }>;
}>) {
  const [{ part }, { atlas }] = await Promise.all([params, searchParams]);
  const asked = isAtlasId(atlas) ? atlas : null;
  const demoPerson = dataMode() !== "personal";
  // A lobe, the cerebellum or the brainstem: from the brain's regions file, not the atlas.
  if (isNamedArea(part)) {
    const regions = await firstBrainRegions(organAtlasOrder(asked));
    if (regions !== null) {
      return (
        <OrganScreen
          key={part}
          model={areaPageModel(part, asked)}
          atlasId={regions.id}
          demoPerson={demoPerson}
          regions={{ url: regions.url, area: part, links: [] }}
        />
      );
    }
    const brain = brainLink(asked);
    return (
      <section className="surface mt-6 flex flex-col gap-3 px-4 py-5 text-sm">
        <p role="status">{ORGAN_PAGE_COPY.noRegions}</p>
        <p>
          <BackLink href={brain.href}>{brain.label}</BackLink>
        </p>
      </section>
    );
  }
  const ref = parseOrganSlug(part);
  const lists = await Promise.all(
    organAtlasOrder(asked).map(async (id) => ({ id, parts: await readAtlasParts(id) })),
  );
  const installed = lists.filter((list) => list.parts !== null);
  if (installed.length === 0) {
    if (ref === null) notFound();
    return (
      <section className="surface mt-6 px-4 py-5 text-sm">
        <p role="status">{ANATOMY_NOT_INSTALLED}</p>
      </section>
    );
  }
  for (const { id, parts } of installed) {
    const model = ref && organPageModel(ref, parts ?? [], asked);
    if (model !== null) {
      const url = model.ref.key === "brain" ? await brainRegionsUrl(id) : null;
      return (
        <OrganScreen
          model={model}
          atlasId={id}
          demoPerson={demoPerson}
          regions={url === null ? null : wholeBrainRegions(url, asked)}
        />
      );
    }
  }
  // A lobe is offered only where its page has something to show.
  const areas =
    (await firstBrainRegions(organAtlasOrder(asked))) === null ? [] : NAMED_AREA_NAMES;
  const near =
    installed
      .map(({ parts }) => organPagesNear(part, parts ?? [], asked, areas))
      .find((links) => links.length > 0) ?? [];
  // Not even the form of a part's name, and close to none.
  if (ref === null && near.length === 0) notFound();
  return <OrganNotFound near={near} />;
}
