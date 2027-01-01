# Open Targets and PrimeKG for the health map: worth it?

24 Dec 2026, health map step 5. Read from each project's own pages; nothing was
downloaded.

## Short answer

Not yet. The health map's Genes and Population views need a handful of links,
each with a paper or a GBD citation. Both graphs are far bigger than that, and
neither gives a link we lack today that a person could read without a paper
behind it. Their terms are not simple either: Open Targets is CC0 overall, but
some sources inside it carry share-alike or "for Open Targets" terms, and
PrimeKG's dataset licence was not stated on the pages we could read. If we
later want more gene or medicine links, take a small, named slice of Open
Targets from sources with open terms, after a yes with its name, source, size
and licence.

## Open Targets Platform

- **Licence:** data CC0 1.0; code Apache 2.0
  (<https://platform-docs.opentargets.org/licence>).
- **Release:** 26.12, 3 Dec 2026
  (<https://platform-docs.opentargets.org/release-notes.md>).
- **Size:** not stated in bytes. Single tables run to over 100 million rows,
  and Google Cloud access is paid beyond 1 TB.
- **What it adds:** target–disease evidence scores with their sources, and
  known drugs per disease. That's useful for "what is known about this gene",
  but a score is not a sentence a person can check without the evidence under
  it.

Inner sources with their own terms, as the licence page lists them:

| Source                                                | Terms                                                       |
| ----------------------------------------------------- | ----------------------------------------------------------- |
| ChEMBL, Human Protein Atlas                           | CC BY-SA 3.0 (share-alike)                                  |
| Europe PMC                                            | per article: CC BY, CC BY-NC or CC0                         |
| ClinVar, Gene2Phenotype, GWAS Catalog, IntAct, Signor | EMBL-EBI terms of use (GWAS Catalog summary statistics CC0) |
| ClinicalTrials.gov (via AACT)                         | ClinicalTrials.gov terms                                    |
| FinnGen                                               | FinnGen terms; summary statistics by request form           |
| SCHEMA                                                | Fort Lauderdale Agreement                                   |
| PMDA                                                  | Public Data License 1.0                                     |
| EMA                                                   | reuse allowed with acknowledgement                          |
| Cancer Gene Census, PanelApp, Project Score           | "commercial use for Open Targets" only                      |

The page also says all sources agreed to use "without restriction by all Open
Targets users", which does not settle the share-alike and "for Open Targets"
rows above. Any slice we take should come only from CC0, CC BY or
EMBL-EBI-terms sources, and keep each row's source.

## PrimeKG

- **Licence:** code MIT (<https://github.com/mims-harvard/PrimeKG/blob/main/LICENSE>).
  The README says the MIT licence covers the software only and points to "the
  respective dataset licenses". It names no licence for the dataset itself.
- **Status:** the README says PrimeKG "has been superseded by OptimusKG" and
  recommends OptimusKG instead.
- **Size:** 17,080 diseases, over 100,000 nodes, 4,050,249 relationships of 29
  kinds. The file size was not stated. Last change listed: Dec 2023 (OMIM added).
- **Inner sources** named in the README: Bgee, CTD, DisGeNET, DrugBank,
  DrugCentral, Entrez Gene, Gene Ontology, HPO, MONDO, OMIM, Reactome, SIDER,
  UBERON, UMLS, Mayo Clinic and Orphanet. The README states no terms for them.
  Some, such as UMLS, DrugBank and OMIM, are usually distributed under their own
  agreements, but we have not checked each one on its own page.

**Not confirmed:** the dataset licence, the per-source terms and the full list
of 20 sources. The Scientific Data paper
(<https://www.nature.com/articles/s41597-023-01960-3>) and the Harvard Dataverse
page (doi:10.7910/DVN/IXA7BM) did not load when we tried. Read them before any
decision.

## What we use instead

The Genes view cites one checked paper per link
(`packages/health-map-sources/genes.ts`). The Population view joins GBD risks
and causes through IHME's own id list, with estimates from the local GBD store
(`packages/health-map-sources/population.ts`, `docs/gbd.md`).
