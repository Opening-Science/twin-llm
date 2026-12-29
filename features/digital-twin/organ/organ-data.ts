import { listBiomarkers } from "@/packages/biomarkers/catalogue";
import { extraLabRowIdsOf } from "@/packages/biomarkers/extra-labs";
import { ORGAN_MAP } from "@/packages/biomarkers/organ-map";

import { type BiomarkerRow } from "../biomarkers/biomarker-rows";
import { linkedRows } from "../environment/pick-part";
import { type OrganPageModel } from "./organ-page";

/** What "Your data" needs of a page: the groups it draws and the organ's body system. */
export type OrganDataPage = Pick<OrganPageModel, "main" | "attached" | "system">;

/**
 * The catalogue markers the reviewed organ table (`ORGAN_MAP`) gives to one of
 * these parts, by their row id: creatinine for the kidney. Body colours an
 * organ by the same table, but its link from a row to a part does not carry
 * every one of them.
 */
const organTableRows = (groups: readonly string[]): ReadonlySet<string> => {
  const loincs = new Set(
    ORGAN_MAP.filter((entry) => groups.includes(entry.organ)).map((entry) => entry.loinc),
  );
  return new Set(
    listBiomarkers()
      .filter((marker) => loincs.has(marker.loincCode))
      // A marker's row is named after its catalogue id (`markerRows`).
      .map((marker) => `bm:${marker.id}`),
  );
};

/**
 * The values of one person that belong on an organ's page: the markers the
 * organ table gives to a part the page draws, first, then the lab values the
 * record holds beside that catalogue (`extra-labs.ts`) and the other rows the
 * Body page links to any such part (`linkedRows`, so the two never
 * disagree), each once, in the rows' own order, and only those with a value.
 * A marker the person has no value for is not listed: the page shows data, not
 * the catalogue.
 */
export const organDataRows = (
  page: OrganDataPage,
  rows: readonly BiomarkerRow[],
): readonly BiomarkerRow[] => {
  const linked = new Set(
    [...page.main, ...page.attached].flatMap((group) =>
      linkedRows(
        {
          kind: "part",
          label: "",
          layer: "organs",
          system: page.system,
          group,
          ontologyId: null,
        },
        rows,
        "hra",
      ).map((row) => row.id),
    ),
  );
  const parts = [...page.main, ...page.attached];
  const own = organTableRows(parts);
  // Creatinine in blood lights no mesh, so only its table says it is the kidney's.
  const extra = new Set(extraLabRowIdsOf(parts));
  const valued = rows.filter((row) => row.value !== null);
  return [
    ...valued.filter((row) => row.source.kind === "marker" && own.has(row.id)),
    ...valued.filter(
      (row) =>
        (linked.has(row.id) || extra.has(row.id)) &&
        !(row.source.kind === "marker" && own.has(row.id)),
    ),
  ];
};

/**
 * Where the panel stands: still reading, read failed, nobody to read, the
 * person chosen on Body is not among those read, a person's own install (whose
 * values are not on the page yet), or the rows.
 */
export type OrganDataState =
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "failed" }>
  | Readonly<{ kind: "nobody" }>
  | Readonly<{ kind: "unknown" }>
  | Readonly<{ kind: "own" }>
  | Readonly<{ kind: "ready"; person: string; rows: readonly BiomarkerRow[] }>;
