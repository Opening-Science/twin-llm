import { notFound } from "next/navigation";

import { ANATOMY_NOT_INSTALLED } from "@/features/digital-twin/anatomy/anatomy-copy";
import {
  brainRegionsUrl,
  readAtlasParts,
} from "@/features/digital-twin/organ/atlas-parts-server";
import {
  organAtlasOrder,
  organPageModel,
  organPagesNear,
  parseOrganSlug,
} from "@/features/digital-twin/organ/organ-page";
import { OrganNotFound } from "@/features/digital-twin/organ/organ-not-found";
import { OrganScreen } from "@/features/digital-twin/organ/organ-screen";
import { OneOrganFacts, OneOrganPicture } from "@/features/scan-viewer/one-organ";
import {
  type OrganOnScan,
  type PageOrgan,
  scanForPage,
} from "@/features/scan-viewer/organ-on-scan";
import { listScans, resolveScanDir } from "@/features/scan-viewer/scan-store";
import { scansOffHere } from "@/features/scan-viewer/scans-switch";
import { dataMode } from "@/infrastructure/data-mode";
import { scanViewerEnv } from "@/infrastructure/env";
import { isAtlasId } from "@/packages/anatomy/manifest";

/** Reads which atlases are installed on every request, as the anatomy status does. */
export const dynamic = "force-dynamic";

/**
 * The open example scan that shows this organ, or null. No scan folder is read while the
 * "CT scans" switch is off.
 */
const organScan = async (page: PageOrgan): Promise<OrganOnScan | null> => {
  if (await scansOffHere()) return null;
  const list = await listScans(resolveScanDir(scanViewerEnv().dataDir, process.cwd()));
  return list.state === "ready"
    ? scanForPage(
        list.scans.flatMap((scan) => (scan.ok ? [scan.manifest] : [])),
        page,
      )
    : null;
};

/**
 * One organ's own page, `/digital-twin/organ/right-kidney` (#1336). The page
 * is made from the reference atlas's own list of parts, so every part an
 * installed atlas has opens; any other part says that it has no page yet, and
 * a misspelled name is asked about ("Did you mean Brain?"). `?atlas=hra-m`
 * asks for one atlas; without it, or where that atlas lacks the part, the
 * first installed atlas that has it is shown.
 *
 * The page itself reads the atlas files, which are public reference anatomy,
 * and the open example scans, which are other people's and never the reader's. In synthetic mode its "Your data" panel then asks for a synthetic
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
  const ref = parseOrganSlug(part);
  const asked = isAtlasId(atlas) ? atlas : null;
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
      const scan = await organScan(model.ref);
      return (
        <OrganScreen
          model={model}
          atlasId={id}
          demoPerson={dataMode() !== "personal"}
          regionsUrl={model.ref.key === "brain" ? await brainRegionsUrl(id) : null}
          scan={
            scan && {
              picture: <OneOrganPicture {...scan} />,
              facts: <OneOrganFacts manifest={scan.manifest} />,
            }
          }
        />
      );
    }
  }
  const near =
    installed
      .map(({ parts }) => organPagesNear(part, parts ?? [], asked))
      .find((links) => links.length > 0) ?? [];
  // Not even the form of a part's name, and close to none.
  if (ref === null && near.length === 0) notFound();
  return <OrganNotFound near={near} />;
}
