import { type BiomarkerRow } from "../biomarkers/biomarker-rows";
import { linkedRows } from "../environment/pick-part";
import { type OrganPageModel } from "./organ-page";

/** What "Your data" needs of a page: the groups it draws and the organ's body system. */
export type OrganDataPage = Pick<OrganPageModel, "main" | "attached" | "system">;

/**
 * The values of one person that belong on an organ's page: the rows the Body
 * page links to any part the page draws (`linkedRows`, so the two never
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
  return rows.filter((row) => row.value !== null && linked.has(row.id));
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
