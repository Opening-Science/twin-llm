import { BackLink } from "@/infrastructure/ui-kit/back-link";

import { YOUR_TWIN_PATH } from "../digital-twin-paths";
import { type OrganPageLink } from "./organ-page";
import { ORGAN_PAGE_COPY as COPY } from "./organ-page-copy";
import { LinkRow } from "./organ-screen";

/**
 * An address without an organ page. A misspelled name is asked about; without
 * a name close to it, it is a part picked on Body that no installed atlas
 * holds by itself (added bones, nerves).
 */
export const OrganNotFound = ({ near }: Readonly<{ near: readonly OrganPageLink[] }>) => (
  <section className="surface mt-6 flex flex-col gap-3 px-4 py-5 text-sm">
    <p role="status">{near.length > 0 ? COPY.noSuchOrgan : COPY.noPage}</p>
    <LinkRow label={COPY.didYouMean} links={near} />
    <p>
      <BackLink href={YOUR_TWIN_PATH}>{COPY.back}</BackLink>
    </p>
  </section>
);
