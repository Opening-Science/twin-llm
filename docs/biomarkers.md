# Biomarkers in the Body twin

Track G puts the 67 Anchor biomarkers into the Body twin. This page says what is
shown, where every piece comes from, and which parts TwinLLM wrote itself.
Code: `packages/biomarkers/`.

## What is shown

- **Values with their published reference interval and a neutral position**:
  below, within or above. The position appears only where Anchor publishes a
  reference interval for the subject's population and the value's unit is the
  interval's UCUM code exactly. Nothing converts units.
- Wording is factual ("Above the published range", "Published range 44–150 mg/dL ·
  Anchor v3"). There are no warning colours and no advice.
- **No position** when the marker is BLOCKING in Anchor (open-twin D11: LOINC
  property and unit disagree for Bor, Kupfer and Vitamin K), when no interval fits,
  or when several do.
- A marker lights the body regions it maps to. Markers with no single body
  location light nothing and say so.

G0 provides the data and the two mapping tables, G1 the highlighting, G2 the
tab below.

## The Biomarkers tab

The second tab of the body panel (Parts · Biomarkers · Measurements). The Demo body
shows Parts and this tab, since it has no scan.

- One row per Anchor marker (`bm:BM-107`), under Anchor's own system, then a
  **Vitals** group (`vital:heartRate`). Search also matches the Anchor id, the
  LOINC code and the English name.
- A row shows the German name, the LOINC display up to its first bracket as the
  English name when it differs, the value and unit, the published range
  ("Published range 44–150 mg/dL · Anchor v3", or "No range to compare with yet",
  or "The published range depends on sex, age or timing" when no single interval fits),
  and with a value its position and the day it was measured. A unit that differs
  from the range's says so instead of a position.
- **Other lab values:** between Anchor's systems and Vitals, one row for each lab
  value the chosen synthetic person's record holds that Anchor does not list
  (`lab:33914-3`, `lab:6299-2` …; "Lab values outside Anchor" below). A row appears only with a
  reading. It shows the value in the unit it was recorded in, the day with how
  it was measured, and "No range to compare with yet" where none is kept here, never a
  position then. An organ's page says that once, under its list. The count line names
  them apart: "14 with values · 67 in Anchor v3 · 1 other lab value · 2 vitals".
- **Where values come from:** the Demo borrows a synthetic cohort person's labs
  (below), Synthetic person 1 by default. Self has no lab source yet, so it lists
  the catalogue and adds Vitals from its own wearable summaries. Each vital names
  where it comes from ("From Oura, 15 Oct 2026", #464). For HRV, resting heart
  rate, blood oxygen and steps the sources are compared under the wearable
  source rules ([wearable-sources.md](wearable-sources.md)): the row shows the
  newest reading the rules kept with its rule and a status ("Sources agree",
  "Source chosen on published evidence"), or "Held back" ("No source chosen")
  with the reason when the newest day's readings disagree and nothing decides.
  The other vitals show
  the first source in the vitals table that has data, newest day, and name a
  later source with a related measure ("WHOOP also records this; Oura comes
  first in a fixed order, so its reading is shown."). Other BodyLoop
  subjects list the catalogue only. The panel shows for every subject, scans or
  not, since the catalogue always has rows.
- **A failed read says so:** when the cohort list or a person's values cannot be
  loaded, the tab says "Could not load synthetic lab values." and lists the
  catalogue without values, rather than looking like a person with no labs.
- **Selecting a row** lights its regions on the loaded atlas; selecting it again
  clears it. HRA lights the row's organ groups, BodyParts3D the systems they belong
  to. Glands and skeletal muscle light nothing on HRA ("Not in this atlas"); on
  BodyParts3D they light the whole system with their note. A vital lights its HRA
  groups, or its whole system where it has none (strain, steps) and on BodyParts3D.
- The selected row says why nothing lights ("No single body location", "Not in this
  atlas.") and, before anyone has moved past the scan, "Move Depth past the scan to
  see it." The highlight never moves the depth (G1).
- Rows light on select only, not on hover.
- The range line and the position come from `rangeChoice` and `placeValue`
  (`packages/biomarkers/range-choice.ts`). The chat tool `range_position`
  (`docs/query-layer.md`) calls the same two, so a value sits in the same place
  in chat as on this tab.

## Lab values for the Demo body

The Demo body has no labs of its own, so in synthetic mode it borrows them from a
person in the synthetic B1 cohort (`docs/warehouse.md`).

- `GET /api/biomarkers/cohort` lists the cohort as "Synthetic person 1…N", in
  `subject_ref` order, so the same seed gives the same numbering. Each person
  carries `sex` (female or male from `subjects.sex`, else null); the select shows
  it, and the Demo body and its atlas follow it (`docs/anatomy.md`, "Atlas and
  body sex").
- `GET /api/biomarkers/cohort/:subjectRef` returns the newest numeric row for each
  Anchor LOINC: `{ loinc, value, unitUcum, effectiveAt }`. Synthea writes rows with
  the same timestamp, so a tie goes to the lower row id and a reload shows the same
  value.
- Scope is the synthetic display scope (`packages/query-tools/synthetic-display.ts`):
  `is_synthetic` rows of a Demo cohort, in any `DATA_MODE`, labelled "Synthetic data".
  The chat's query tools keep their stricter rule (`docs/warehouse.md`).
- Every read writes an audit row (`biomarkers.cohort.list`, `biomarkers.cohort.values`),
  refusals and failed reads included, with the row count.
- Matching is by exact LOINC; units are never converted. In the `synthea-v4-seed42`
  cohort 20 of the 67 markers have values. Ferritin (`ug/L`) and total protein
  (`g/dL`) arrive in a different unit from Anchor's, so they show without a position.
- The warehouse stores no sex or age, so a cohort person matches only intervals with
  no sex or age constraint (`general_adult`: HbA1c, sodium, potassium,
  triglycerides …). The Demo body's sex is not used: the labs belong to someone else.
- The same values read also returns `vitals`: the newest heart rate (`8867-4`, in
  open-twin fhir-core `LOINC_CODINGS`) and respiratory rate (`9279-1`, what Synthea
  writes and open-twin's Google Health daily mapper uses), for the live twin (G4). One
  read, one audit row with both lists. The cohort has no HRV. The tab lists the same
  two rates under **Vitals**, so the heart's and the lungs' cards link them.
- The cohort has no resting heart rate either. The card under the body shows the demo
  person's (`DEMO_PERSON_A`), whoever's labs are picked, so the tab and the heart's card
  list that number with "From the demo person, last night" (`demoRestingRows`). The
  tab's count of vitals includes it; whether the picked person has any values does not.
- It also returns `extraLabs`: the newest numeric row of each code in
  `packages/biomarkers/extra-labs.ts`, in the same read and audit row. A code Anchor
  lists is never returned there.

## Live vitals (G4)

What drives the live twin, and the one rule that is a judgement (`features/digital-twin/live/live-rates.ts`):

- **Heartbeat:** the newest heart rate. Demo: the chosen synthetic person's `8867-4`.
  Self: the first `heartRate` source with data (`vitals.ts`), else resting heart rate.
- **Breathing:** the newest respiratory rate. Demo: `9279-1`. Self: Google Health's
  daily respiratory rate, the only wearable that reports one. No rate, no breathing.
- A reading counts only with a real calendar day (Whoop's `unknown` day is skipped),
  a unit from a closed list matched exactly and never converted, and a positive,
  plausible value: heart rate `bpm`, `/min` or `per minute` (25–230), breathing
  `/min` or `per minute` (3–60), HRV `ms` or `millisecond` (1–300). Oura and Whoop
  store `bpm` and `ms`; Google Health stores the FHIR display unit of the UCUM code
  (`per minute`, `millisecond`). Anything else gives no motion, never a guessed rate.
- One value per day: a day can hold Oura's night (`long_sleep`) and a nap. Only the
  night counts, and a day with only a nap gives no reading. Of several other readings on
  one day the mean is used, and the metric key breaks a remaining tie, so the API's order
  never matters.
- An old reading still animates. Every line says it is the last
  reading and how old it is, from the reading's day and the viewer's own day:
  "Pulse at 61 bpm · last reading 14 Mar 2025 (1 year ago) · Synthetic person 1
  heart rate".
- **HRV below this person's usual level**: the newest day's HRV is
  at least 20% below the median of the same person's previous 28 days (day 28
  included), and those days hold at least 14 readings. The check is
  `latest × 5 ≤ usual × 4`, so no rounding decides the edge. It compares a person
  only with themself, never with a population, and the viewer never calls it
  stress. The line names both numbers, the reading's date and age, and the source.
  The Demo never shows it: the cohort has no HRV, and none is made up. The rule is
  tested on synthetic series only.

## Wearable scores: third-party markers (#1055)

WHOOP and Oura compute some numbers with their own undisclosed methods. These
scores have no LOINC code, so they are not clinical measures. They still travel
with the record: each one is an Observation under the vendor's own code system
(`http://opentwin.ch/fhir/CodeSystem/whoop` or `…/oura`). The Observation also
carries the tag `https://opening.science/twinllm|third-party-marker` ("Third-party
marker: a vendor's own score, not a clinical measure") so no reader takes it for a
clinical measure. Code: `infrastructure/open-twin-adapters/third-party-marker.ts`,
applied by the WHOOP and Oura bundle builders.

| Vendor | Code                | What it is                                                                |
| ------ | ------------------- | ------------------------------------------------------------------------- |
| WHOOP  | `recovery-score`    | Recovery, 0–100                                                           |
| WHOOP  | `day-strain`        | Day strain                                                                |
| WHOOP  | `sleep-performance` | Sleep performance, % (WHOOP's sleep score)                                |
| WHOOP  | `workout-strain`    | Workout strain, a component of the `workout` Observation, which is tagged |
| Oura   | `readiness-score`   | Readiness, 0–100, with its contributor scores as components               |
| Oura   | `sleep-score`       | Sleep score, 0–100, with its contributors and score deltas as components  |
| Oura   | `activity-score`    | Activity score, 0–100, with its contributor scores as components          |
| Oura   | `resilience-level`  | Resilience level, with its contributor scores as components               |

A test fails if open-twin declares a new WHOOP or Oura score (`{score}` unit) that
this list does not cover. Readings with a LOINC code (steps, heart rate during
workouts, workout duration, resting heart rate) are measurements and are not
tagged. Neither are vendor readings that measure something physical without a
LOINC code yet, such as HRV (RMSSD) or sleep efficiency.

## From Anchor, unchanged

From `@open-twin/anchor-layer` at the pin in `docs/open-twin-pins.md`
(`data/anchor-layer.v1.json`, compiled by open-twin from
`2026_07_28_OpenTwin_AnchorLayer_v3_Consolidated.xlsx`):

- 67 biomarkers: id, German name, LOINC code and display, tier, UCUM unit, source unit.
- `system_id`: one of the nine open-twin systems. TwinLLM never assigns or changes
  a marker's system (D12, D14).
- `region_ids`: 20 regions from Anchor's curated organ mapping.
- Flags: BLOCKING, NOTE ("region assigned by override, confirm") and OPEN.
- 44 reference intervals for 30 markers: issuer, assay, source URL, retrieval
  date, population, low, high, UCUM unit, the range text as printed.

Interpretive bands (LDL: optimal / gut / grenzwertig …) are never read as a reference
interval (open-twin D-c). LDL therefore shows its value without a position.

## Written by TwinLLM

Everything below is TwinLLM's, visual only, and reviewed by Peter in G0.

### Population matching (`population.ts`, `catalogue.ts`)

Anchor names each interval's population with a key such as `age_>18J_male`,
`female_Follikelphase`, `time_vor_10h` or `fasting_adult`.

- **Parsing:** the key becomes constraints for sex, age, cycle phase, time of day
  and fasting. An unknown token makes the key match nobody.
- **Missing facts:** a constraint the subject's context says nothing about is not
  met. Without an age there is no `age_>18J` interval, and a glucose not known to
  be fasting gets no fasting range.
- **One match only:** an interval is used only when exactly one fits. DHEA-S at 34
  sits in two age bands and gets none.
- **Adults:** `adult` adds no constraint, because TwinLLM subjects are adults.

### Unrenderable markers (`unrenderable.ts`)

open-twin D12 names 14 markers with no single body location:

- the blood count (BM-423 to BM-430);
- IgA, IgG and IgM (BM-431 to BM-433);
- Kreatinin (BM-436), Harnsäure (BM-136) and hsCRP (BM-079).

The list exists upstream only as prose, so it is copied here. These markers light
nothing, even where a region has a mesh (Kreatinin lists `kidney`), and are never
moved to a neighbouring system.

### Anchor region → twin atlas (`region-anatomy.ts`)

- **HRA groups:** organ-group keys from `packages/anatomy/hra-groups.ts`, so single
  organs light on the two HRA atlases.
- **BodyParts3D:** one merged mesh per system, so it can only show the whole system
  those organs belong to in the atlas's own classification. This can differ from
  the marker's Anchor system: Anchor files liver under digestive, the atlas under
  metabolic. The highlight follows the atlas; grouping in the UI follows Anchor.

| Region                                    | HRA groups                                      | BodyParts3D     | Why                                                                                                    |
| ----------------------------------------- | ----------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------ |
| liver                                     | liver, liverducts, ductsliver                   | metabolic       | In both HRA atlases                                                                                    |
| biliary                                   | gallbladder, gallbladderducts, ductsgallbladder | metabolic       | In both HRA atlases                                                                                    |
| gut                                       | smallintestine, largeintestine, colon           | digestive       | Calprotectin is a stool marker for the intestine                                                       |
| vasculature                               | bloodvasculature                                | cardiovascular  | In both HRA atlases                                                                                    |
| kidney                                    | kidney, renalpelvis                             | endocrine       | The upstream HRA table files kidney under endocrine                                                    |
| gonads                                    | ovary, testis                                   | reproductive    | Ovary in HRA female; HRA male has no testis mesh, so nothing lights there                              |
| prostate                                  | prostate                                        | reproductive    | HRA male only                                                                                          |
| bone                                      | vertebrae, pelvis, sternum, manubrium, knee     | musculoskeletal | The only bone groups HRA has                                                                           |
| skeletal_muscle                           | –                                               | musculoskeletal | HRA has only knee, eye and larynx muscles. Note: "Muscles not modelled one by one; whole system shown" |
| thyroid, parathyroid, pituitary, adrenal  | –                                               | endocrine       | No HRA atlas has these glands. Note: "Gland not modelled; whole system shown"                          |
| lipid_transport                           | none                                            | none            | Carried in blood; these markers also list vasculature and liver                                        |
| micronutrient_status, electrolyte_balance | none                                            | none            | Whole-body states, not places                                                                          |
| metabolic_glycemic                        | none                                            | none            | Not pinned to the pancreas; Anchor marks the region an override to confirm                             |
| systemic_inflammation                     | none                                            | none            | hsCRP, D12 unrenderable                                                                                |
| immune                                    | none                                            | none            | Lymph nodes are deliberately unmapped; immune is not one of the nine systems                           |
| bone_marrow_blood                         | none                                            | none            | Marrow is not modelled; the blood count is D12 unrenderable                                            |

Pituitary is not moved to `brain` and adrenal is not moved to `kidney`. A marker
whose regions all map to none gets "No single body location". 32 of the 67
markers light something.

**Your Day** uses these HRA groups to show all charts with readings for the
selected part and day. It also uses the wearable links in `vitals.ts`, including
the secondary heart link for HRV. A chart with multiple targets is listed for
each mapped part, but its **Show anatomy** action selects only the first target
present in the atlas. For example, LDL opens Blood vessels and is also listed
under Liver; calcium is listed under mapped bones. Whole-system-only mappings
are not assigned to individual parts. Replay glucose streams retain their
illustrative pancreas link, separate from the Anchor lab glucose mapping.

### Biomarker → organ (`organ-map.ts`): a reviewed research-use mapping

A second, smaller table for reading values organ by organ. Unlike the region
table it names one organ per marker, as an HRA organ-group key, and only where
the marker clearly belongs to that organ. `organStatus(values)` returns, per
organ, the marker furthest from its published range (above or below beats
within; the first marker in the table keeps a tie) and that marker's name. A
value with no position sets nothing. In the environment, an organ's info card
shows that line ("Range position: Gamma-GT (GGT) · Above the published range");
nothing is coloured, since the twin has no position colours.

| Organ         | HRA group        | Markers                                                                                                                   | Note                                                                                                                                                            |
| ------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Liver         | liver            | GPT (ALAT) 1742-6, GOT (ASAT) 1920-8, Gamma-GT (GGT) 2324-2                                                               | Anchor region liver. Bilirubin and albumin are not in Anchor v3; see "Lab values outside Anchor".                                                               |
| Kidney        | kidney           | Kreatinin 2160-0                                                                                                          | Anchor region kidney. D12 keeps its row from lighting; the card line is text only. No eGFR or urea in Anchor v3.                                                |
| Pancreas      | pancreas         | HbA1c 4548-4, Glukose 1558-6                                                                                              | Anchor region metabolic_glycemic, flagged "region assigned by override, confirm"; Anchor's organ wording for HbA1c says pancreatic, for glucose only metabolic. |
| Blood vessels | bloodvasculature | Cholesterin (gesamt) 2093-3, HDL-Cholesterin 2085-9, LDL-Cholesterin 2089-1, Triglyceride 2571-8, Lipoprotein (a) 10835-7 | Anchor region vasculature. LDL and Lp(a) have no reference interval, so they never set a position.                                                              |

Left unmapped, on purpose: the thyroid (TSH, free T4: no atlas has the gland),
the blood count and ferritin (no blood or marrow mesh; D12), bone (calcium,
vitamin D: HRA has five bone groups and no single bone id), and lungs, heart and
blood pressure (SpO2, resting heart rate and blood pressure are not Anchor
markers). Every code in the table must exist in the catalogue and every organ
in `hra-groups.ts`; `organ-map.test.ts` checks both.

### Biomarker state of a twin focus (`focus-state.ts`)

The `twin.body` chat view (#48) focuses the twin on an organ or a system from
`packages/anatomy/twin-focus.ts`. `focusOrgans` names the organ-map organs under
it: a focus organ is itself (or nothing, for heart, lung and brain, which have no
mapped lab marker), a system every mapped organ the HRA group table files under it
(metabolic: liver and pancreas; cardiovascular: blood vessels; endocrine: kidney,
as upstream files it). `focusLoincs` gives the codes to read and
`focusOrganStatus` is `organStatus` kept to those organs. Nothing is coloured; the
view says the position in words.

### Lab values outside Anchor (`extra-labs.ts`)

A synthetic person's record holds lab values Anchor v3 does not list. Anchor stays
as open-twin compiles it. These rows stand beside it, as the vitals do, so that an
organ's page can show what the record holds for that organ.

- **Why Anchor has none of them:** its core set admits a marker only when at least
  two of its three providers offer it. The workbook's Exclusions sheet leaves out
  urea (Harnstoff, BM-137) and the urine test strip (Urinstatus, BM-388) on that
  rule, and its pool of 422 markers has no filtration rate. Of the kidney panel it
  keeps creatinine in serum or plasma (BM-436). The same rule leaves out alkaline
  phosphatase (BM-007) and bilirubin (BM-056), each offered by one provider; the
  pool has no albumin.
- **What a row carries:** the LOINC code and name as the cohort writes them, the
  UCUM unit of the code's property, and Anchor region ids. The regions are read
  through the region table above, so a row lights what an Anchor marker of that
  region lights. No body system is assigned (D12, D14). Of these
  values D12 names only creatinine. That urea nitrogen, the filtration rate and the
  urine values light the kidney is TwinLLM's own choice, and so are the liver
  values' regions: liver and biliary for bilirubin, as Anchor has for Gamma-GT; the
  same two and bone for alkaline phosphatase, which bone makes too; liver for albumin.
- **Its organ:** each row also names the one organ whose page lists it, as an HRA
  organ-group key, like the organ table above (`extraLabRowIdsOf`). Lighting and
  listing differ for creatinine in blood: D12 gives Anchor's creatinine no single
  body location, so this row lights nothing either, and the kidney's page lists
  both.
- **Range of the urine albumin to creatinine ratio:** below 30 mg/g creatinine for
  adults, men and women (IMD Labor Berlin-Potsdam, "Referenzbereiche Standort
  Potsdam", Stand 28.09.2015, page 29 of the PDF, retrieved 2026-12-29;
  Anchor takes 16 of its intervals from the same document). The bound is stored and
  shown as `≤ 30`, as Anchor does with a "<" bound. The same document prints < 20
  mg/g for adults as a comparison line in its children's table (page 31); the
  adults' table is the one used.
- **Ranges of the liver values:** the same document gives total bilirubin as 0.12 to
  1.23 mg/dl for men and women (page 1) and alkaline phosphatase as 40.2 to 130 U/l
  for men and 55 to 105 U/l for women (page 3). The children's table (page 15) has
  other bounds for alkaline phosphatase up to 18, as high as 366 U/l for boys over 13,
  so its range asks for an adult age too. A row is built without the person's sex or
  age, so alkaline phosphatase says its range depends on both and gets no position.
  Beside bilirubin's other column, 2 to 21, the document prints mmol/l; the two
  columns agree only as µmol/l, so that is read as a misprint, and the mg/dl column is
  the one used. Anchor's workbook holds newer ranges from IMD Berlin's catalogue of
  2025 for both, outside its core set: RI-006, 40 to 150 U/l over 20 years, and
  RI-015, 0.2 to 1.2 mg/dl over 18. They are not used: that document no longer opens
  at its address, so they cannot be checked, and they ask for an age.
- **Limit, a minor in the cohort:** a range for "adults" adds no condition, because
  the twin's subjects are taken to be adults. One of the 22 people with liver values
  is 17 at the newest reading, so his bilirubin is placed against the adults' range.
  The document's range for children over 30 days is 0.18 to 0.99 mg/dl.
- **No range for the other six, so no position:** the document has nothing that
  fits. It lists creatinine clearance by age, not a filtration rate estimated with
  the MDRD formula; urea, not urea nitrogen; creatinine without saying it is for
  whole blood; total protein in urine (23 to 100 mg/l), but not for a test strip;
  and albumin in blood only as a share of all protein (electrophoresis, in %). A
  range is added only with its issuer, source and retrieval date, as Anchor records
  them. The laboratory calls its ranges dependent on the method and for orientation.
- **eGFR is not worked out from the creatinine:** the code's name says MDRD, a
  formula that estimates filtration from creatinine, but the synthetic records do not
  follow it. Worked out from a creatinine recorded at the same moment, in serum or in
  blood, with or without the formula's ancestry factor, MDRD comes within 5% of 85 of
  734 adult readings in `synthea-v4-seed42`. In the demo cohort,
  `synthea-v4-seed2412`, it is 88 of 872. That is MDRD with the constant 175; with
  the older constant 186 allowed as well, 149 of those 872 match. So the row says the
  value is shown as recorded, and names no formula.
- **Units:** a reading shows in the unit it was recorded in and nothing is
  converted. Where that is not the code's unit, the row says so.
- **Never both:** a code that Anchor comes to list leaves this table.
  `extra-labs.test.ts` fails until it does, and the read returns it as an Anchor
  value only.

| Set        | Code      | Name shown                        | Unit of the code   | In `synthea-v4-seed42`                                              | Lights                   | Organ  |
| ---------- | --------- | --------------------------------- | ------------------ | ------------------------------------------------------------------- | ------------------------ | ------ |
| Filtration | `33914-3` | eGFR                              | `mL/min/{1.73_m2}` | 26 people, 907 readings: 453 in the code's unit and 454 in `mL/min` | kidney, renal pelvis     | kidney |
| Blood      | `3094-0`  | Urea nitrogen                     | `mg/dL`            | 18 people, 537 readings                                             | kidney, renal pelvis     | kidney |
| Blood      | `6299-2`  | Urea nitrogen in blood            | `mg/dL`            | 33 people, 696 readings                                             | kidney, renal pelvis     | kidney |
| Blood      | `38483-4` | Creatinine in blood               | `mg/dL`            | 33 people, 696 readings                                             | nothing (D12)            | kidney |
| Urine      | `14959-1` | Urine albumin to creatinine ratio | `mg/g`             | 5 people, 49 readings                                               | kidney, renal pelvis     | kidney |
| Urine      | `5804-0`  | Protein in urine, amount          | `mg/dL`            | 11 people, 603 readings                                             | kidney, renal pelvis     | kidney |
| Liver      | `6768-6`  | Alkaline phosphatase              | `U/L`              | 22 people, 448 readings                                             | liver, gallbladder, bone | liver  |
| Liver      | `1975-2`  | Bilirubin                         | `mg/dL`            | 22 people, 448 readings                                             | liver, gallbladder       | liver  |
| Liver      | `1751-7`  | Albumin                           | `g/dL`             | 22 people, 448 readings                                             | liver                    | liver  |

Urea nitrogen is not urea: Anchor's workbook names urea (Harnstoff, in mg/dl), a
different quantity, and nothing is converted. The workbook does hold intervals for
urea (RI-068 and RI-069: 19.0 to 44.1 mg/dl for men and 15.0 to 40.0 mg/dl for
women aged 18 to 50, IMD Berlin). They are not used here, because a urea range
does not fit a urea nitrogen reading. Anchor's own creatinine is the serum
or plasma code (`2160-0`), which 18 of these people have; 33 have the code in
blood.

Left out for now, though the cohort holds them: the rest of the urine test strip
(glucose, ketones, bilirubin, pH and specific gravity, the last two written in two
different units), the test strip's yes-or-no results and the urine sediment, which
are not numbers, and the weight lost in a dialysis session (`74006-8`). For the
liver: globulin (`10834-0`), whose 315 readings are 2.0 to 3.5 written in g/L, about
ten times too low for that unit (as g/dL they would fit), and which is largely made
by immune cells; and the clotting values (INR `6301-6`, prothrombin time `5902-2`),
whose range is another one for people on blood thinners.

The counts are from the cohort's 37 patient files (content checksum
`f4941fab…`, the cohort `evaluation/cohort-codes.v1.json` names), read on 28 Dec 2026. The names shown are the short names in
`packages/warehouse/cohort-measure-names.ts`.

### Wearable vitals → body system (`vitals.ts`)

Vitals are not Anchor biomarkers, so Anchor has no system for them. The sources
are the stored metric stems from `infrastructure/format-measure.ts`.

| Vital              | Sources                                                                       | System          | HRA groups                                           |
| ------------------ | ----------------------------------------------------------------------------- | --------------- | ---------------------------------------------------- |
| heart rate         | sleep.hr, whoop.cycle.avg_hr, google.heart-rate                               | cardiovascular  | heart                                                |
| resting heart rate | whoop.recovery.rhr, google.daily-resting-heart-rate                           | cardiovascular  | heart                                                |
| HRV                | sleep.hrv, whoop.recovery.hrv, google.daily-heart-rate-variability            | nervous         | allenbrain and brain, with heart as a secondary link |
| SpO2               | whoop.recovery.spo2, google.oxygen-saturation, google.daily-oxygen-saturation | respiratory     | lung                                                 |
| respiration        | google.daily-respiratory-rate                                                 | respiratory     | lung, trachea                                        |
| sleep              | sleep.score, sleep.duration, sleep.efficiency, whoop.sleep.*                  | nervous         | allenbrain and brain                                 |
| strain             | whoop.cycle.strain                                                            | cardiovascular  | whole system                                         |
| steps              | activity.steps, google.steps                                                  | musculoskeletal | whole system                                         |

Decisions and open points:

- **HRV:** reflects autonomic regulation, hence nervous. It is measured from
  beat-to-beat timing at the heart, hence the secondary link: the heart's card lists
  it too, while its row lights the brain.
- **Strain:** cardiovascular, because Whoop computes it from heart rate.
- **Sleep:** nervous, matching open-twin's own region contract
  (`sleep_recovery → nervous`).
- **Stress:** no wearable here reports it, so there is no row.
- **Composite scores** (readiness, recovery, activity) get no system.

### Male and female twin targets (`twin-targets.ts`, `atlas-groups.ts`)

open-twin stops at the nine body systems (D14); the mesh to light belongs here, with
the atlases. `twinTargetRows()` is the marker list with a `target3d` column per donor:
one row per Anchor marker keyed by its LOINC code, then one per open-twin measurement
key that feeds a vital (`MEASUREMENT_VITALS`, checked against open-twin's catalogue at
the current pin).

- A target is a list of HRA group keys, exactly as the atlas's
  `anatomical_structure_of` writes them: `#VHMHeart` on the male atlas,
  `#VHFHeartV1.1` on the female. Node names are not used, because a loader rewrites
  them.
- The organ groups are the ones the Biomarkers tab already lights (the region table
  and the vitals table above). `target3d()` keeps the keys of one donor's atlas that
  match them, the same match the twin makes.
- Empty where that atlas has no mesh, never a neighbour: the male atlas has no
  testis, sternum or manubrium, the female none for the prostate, and neither has the
  glands. D12 markers, steps and strain are empty on both.
- `atlas-groups.ts` pins the keys of `hra-m.ao.glb` (50) and `hra.ao.glb` (61). A test
  reads the installed atlases, when present, and fails when they differ.

26 of the 67 markers have a target on at least one donor.

The brain is two groups. On both HRA atlases the `brain` group is the optic chiasm
only; the whole brain is the separate `allenbrain` group (`#VHMAllenBrain`,
`#VHFAllenBrain`). A brain focus, HRV and sleep light both (`BRAIN_GROUPS` in
`packages/anatomy/twin-focus.ts`), and a click on either names the brain (#701).

## open-twin decisions this follows

- **D11:** BLOCKING unit mismatches are not fixed or converted here; such
  markers get no position.
- **D12:** a marker's region key is its Anchor `system_id`, one of nine
  systems. Unrenderable markers are never moved to a neighbouring system.
- **D14:** TwinLLM is the geometry and UI layer. It does not score, map
  terminology or assign systems; the two tables above only say which meshes to
  light.
- **D-c:** reference intervals and interpretive bands stay separate.

## Credits and licences

- **Anchor catalogue:** `@open-twin/anchor-layer`, the Open Science Foundation's open-twin, MIT.
  Cite open-twin as in its `CITATION.cff`. Compiled from the Anchor workbook v3
  (original marker list by Robin Wilkening).
- **LOINC:** codes and names are © Regenstrief Institute, Inc., used under the
  LOINC licence, https://loinc.org/license/.
- **Reference intervals:** credited per row to their issuer and source URL as
  published in Anchor.
- **Atlases:** HuBMAP Human Reference Atlas, CC BY 4.0, and BodyParts3D © DBCLS,
  CC BY 4.0. See `NOTICE` and `docs/anatomy.md`.
