import { notFound } from "next/navigation";

import { ANATOMY_NOT_INSTALLED } from "@/features/digital-twin/anatomy/anatomy-copy";
import {
  brainRegionsUrl,
  readAtlasParts,
} from "@/features/digital-twin/organ/atlas-parts-server";
import {
  areaPageModel,
  brainLink,
  isBrainPage,
  wholeBrainRegions,
} from "@/features/digital-twin/organ/brain-areas";
import {
  organAtlasOrder,
  organPageModel,
  parseOrganSlug,
} from "@/features/digital-twin/organ/organ-page";
import { ORGAN_PAGE_COPY } from "@/features/digital-twin/organ/organ-page-copy";
import { OrganScreen } from "@/features/digital-twin/organ/organ-screen";
import { YOUR_TWIN_PATH } from "@/features/digital-twin/digital-twin-paths";
import { BackLink } from "@/infrastructure/ui-kit/back-link";
import { dataMode } from "@/infrastructure/data-mode";
import { isAtlasId } from "@/packages/anatomy/manifest";

/** Reads which atlases are installed on every request, as the anatomy status does. */
export const dynamic = "force-dynamic";

/**
 * One organ's own page, `/digital-twin/organ/right-kidney` (#1336). The page
 * is made from the reference atlas's own list of parts, so every part an
 * installed atlas has opens; any other part says that it has no page yet. `?atlas=hra-m` asks for
 * one atlas; without it, or where that atlas lacks the part, the first
 * installed atlas that has it is shown.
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
  // A lobe, the cerebellum, the brainstem or the deep parts: from the brain's regions file, not the atlas.
  if (isBrainPage(part)) {
    for (const id of organAtlasOrder(asked)) {
      const url = await brainRegionsUrl(id);
      if (url !== null) {
        return (
          <OrganScreen
            key={part}
            model={areaPageModel(part, asked)}
            atlasId={id}
            demoPerson={demoPerson}
            regions={{ url, area: part, links: [] }}
          />
        );
      }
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
  if (ref === null) notFound();
  const lists = await Promise.all(
    organAtlasOrder(asked).map(async (id) => ({ id, parts: await readAtlasParts(id) })),
  );
  const installed = lists.filter((list) => list.parts !== null);
  if (installed.length === 0) {
    return (
      <section className="surface mt-6 px-4 py-5 text-sm">
        <p role="status">{ANATOMY_NOT_INSTALLED}</p>
      </section>
    );
  }
  for (const { id, parts } of installed) {
    const model = organPageModel(ref, parts ?? [], asked);
    if (model !== null) {
      const url = ref.key === "brain" ? await brainRegionsUrl(id) : null;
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
  // A part picked on Body that no installed atlas holds by itself (added bones, nerves).
  return (
    <section className="surface mt-6 flex flex-col gap-3 px-4 py-5 text-sm">
      <p role="status">{ORGAN_PAGE_COPY.noPage}</p>
      <p>
        <BackLink href={YOUR_TWIN_PATH}>{ORGAN_PAGE_COPY.back}</BackLink>
      </p>
    </section>
  );
}
