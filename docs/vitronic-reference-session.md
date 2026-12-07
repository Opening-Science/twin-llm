# BodyLoop reference session: run sheet

The step-by-step sheet for the reference-scan session at the scanner before it
moves on 15 December 2026 (#614). What the set holds, where it is stored and the
list are in [vitronic-reference-scans.md](vitronic-reference-scans.md); this page
is what to do on the day, in order. Print it or keep it open on the operator's
machine.

Anything marked **to confirm** is not known from the repo or the issue. Settle
it before the session, or write down what was found on the day.

## 1. Before the day

- [ ] Number of reference people and repeats per person agreed (**to confirm**)
- [ ] Which presets the scanner offers today, by name (**to confirm**; the
      cycle CLI uses `preset_id: -1` and report preset `Default`)
- [ ] Whether a non-human test object is scanned as well (**to confirm**; if so,
      it is a subject like any other, labelled as an object)
- [ ] Session time booked at the scanner site, before 15 December
- [ ] Operator's machine: TwinLLM running locally, signed in, disk encrypted,
      free space for 25–60 MB per mesh plus the scanner's own export
- [ ] `.env.local` has `BODYLOOP_*` for the cycle CLI, and
      `BODYLOOP_TLS_FINGERPRINT` is the full SHA-256 (not the 12-character prefix)
- [ ] `.env.local` has `VITRONIC_BASE_URL`, `VITRONIC_API_TOKEN` and
      `VITRONIC_PROBAND_ID` (Self's scan key), which `vitronic:connect` reads
- [ ] A fresh API token minted (`bun run vitronic:mint`) if the old one may
      have expired; paste the minted token into `VITRONIC_API_TOKEN`
- [ ] The stored pin's fingerprint prefix written down from the BodyLoop status
      (`GET /api/vitronic/status`), to compare against on the day
- [ ] Consent wording ready for each person (see step 3)

## 2. Connection check (at the scanner, first thing)

`vitronic:connect` (and Connectors → BodyLoop → Save connection) re-pins: it
stores whatever certificate the scanner shows now, never reports a mismatch, and
resets the upload secret. It is not a pin check.

- [ ] Re-sync one existing Self scan in Digital Twin. Sync uses the stored pin,
      so a changed certificate fails here before anything is sent
- [ ] Only if a new token has to be stored: run `bun run vitronic:connect`, and
      only after the step above succeeded. Check the prefix it prints against
      the one written down before the day; if it differs, stop
- [ ] Digital Twin → Self → scan list loads from the scanner (not only stored scans)

## 3. Subjects: synthetic or consented only

Only two kinds of subject are scanned: a non-human test object, or a person who
has given consent for this reference set. No one is scanned "just to try".

For each person, before their first scan:

- [ ] Consent given and recorded, by the person, for: being scanned, the mesh
      and measures kept on the operator's machine, and use as a reference for
      post-move comparison and open-anatomy's scan enhancement
- [ ] They know the scans never go to GitHub, CI or any shared drive, and how to
      have them deleted
- [ ] A label chosen that is not a name (for example `ref-a`, `ref-b`)
- [ ] A pseudonym for the scanner's `key_external` (not a name, not the label)
- [ ] Proband created on the scanner:
      `bun run vitronic:cycle create-proband --key-external <pseudonym> --execute`;
      write down the `proband_id` it prints
- [ ] Subject created in TwinLLM with `label`, `source: "scanner"`, `probandId`,
      `consentRecordedAt`, `consentBy`, `consentNote` (`POST /api/vitronic/subjects`;
      a form in the app for other subjects is **to confirm**)

## 4. What to scan, and in what order

Per person, in this order, without them leaving the scanner between repeats:

1. Default preset, repeat 1
2. Default preset, repeat 2, then 3 … up to the agreed number
3. Each other preset once, in the order the scanner lists them

Then the next person. The test object, if used, goes first, so a connection or
settings problem shows before anyone stands in the scanner.

Each scan:

```bash
bun run vitronic:cycle create-scan --proband-id <n> --execute   # prints viatar_id
bun run vitronic:cycle start --viatar-id <n> --target analyzed_avatar_3d --execute
```

`start` asks for the typed line `yes, the person is in position`, counts down
10 s, then polls every 5 s. Exit 0 is Ready, 1 is an error, 2 is ten minutes
without Ready. If presets other than the default are chosen in the scanner's own
UI instead, note that on the sheet (**to confirm** how presets are selected).

## 5. Settings to record

Once per session:

| Setting                                | Value                     |
| -------------------------------------- | ------------------------- |
| Date, start and end time               |                           |
| Site and room                          |                           |
| Operator                               |                           |
| BodyLoop API version                   | 0.13.7 expected, confirm  |
| Scanner software / firmware version    | **to confirm** where read |
| TLS pin prefix                         |                           |
| TwinLLM commit on the operator machine |                           |

Per scan, the parameters `vitronic:cycle create-scan` sends today
(`DEFAULT_VIATAR_PARAMETERS` in `scripts/vitronic/cycle.ts`). Record them as
sent; if any is changed on the day, write the new value against that scan.

| Group                | Parameter                   | Sent       |
| -------------------- | --------------------------- | ---------- |
| `analyzed_avatar_3d` | `preset_id`                 | `-1`       |
|                      | `palp_snap_distance`        | `0.05`     |
|                      | `orphaned_palpation_marker` | `true`     |
| `avatar_3d`          | `clothing`                  | `Tight`    |
|                      | `model`                     | `No Model` |
|                      | `reverse`                   | `false`    |
| `imageset_2d`        | `exposure_time`             | `30000`    |
|                      | `projector_brightness`      | `83`       |
|                      | `ring_brightness`           | `40`       |
|                      | `keep_images`               | `false`    |
| `mesh_3d`            | `detail`                    | `High`     |
|                      | `texture`                   | `true`     |
| `report`             | `preset`                    | `Default`  |

Also per scan, by hand: `viatar_id`, preset name, repeat number, what the person
wore (scans are sent with `clothing: Tight`), and anything unusual (moved, hair loose,
a re-do).

## 6. File naming

- TwinLLM names its own files: `data/vitronic/<userId>/<glb_sha256>.glb` (or
  `.glb.enc` in personal mode). Do not rename them.
- The scanner's own export, copied to the encrypted disk, goes in one folder per
  session: `bodyloop-reference-<YYYY-MM-DD>/`, one file or folder per scan named
  `<subject_label>_v<viatar_id>_<preset>_r<repeat>` plus the export's own
  extension (**to confirm** what the export holds and its format).
- The session sheet is `bodyloop-reference-<YYYY-MM-DD>/session.md` in the same
  folder. Labels and ids are fine there; names never are.

## 7. Where files go: local only, never git

- Meshes, measures, exports and the session sheet stay on the operator's
  machine (encrypted disk) and its backup, outside every git checkout
- Never in GitHub, CI, an issue, a PR, a chat, a screenshot or a render
- Git ignores `data/vitronic/` and every mesh or point-cloud format, and
  `features/vitronic/no-scans-in-git.test.ts` fails if one is tracked
- Before leaving the site: `git status` in the TwinLLM checkout shows no new
  files

## 8. QA after each scan

Before the next scan starts:

- [ ] `start` exited 0 (Ready)
- [ ] Digital Twin → subject → that scan shows **synced**, not incomplete
      (sync by hand if auto-sync has not reached it)
- [ ] The preset shown matches the one planned
- [ ] The mesh opens in the viewer and the body is whole: no missing limbs,
      large holes or stray pieces (looked at close up, all the way round)
- [ ] Measures and markers show in the panel
- [ ] Body height in the properties is plausible for the person (**to confirm**
      whether a tape height is taken to compare)
- [ ] For repeat 2 onward: body height and volume close to repeat 1
      (tolerance **to confirm**; write the difference down either way)
- [ ] `viatar_id`, preset and repeat written on the sheet

After each person, and again at the end:

- [ ] `bun run vitronic:reference-list` counts match the scans made
- [ ] `bun run vitronic:reference-list -- --check` exits 0

## 9. What to re-do on failure

| What happened                                     | What to do                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start` exits 1                                   | Read the error first: a confirmation typo, login failure, HTTP error while polling, pin mismatch or audit failure all exit 1, as do Failed and Aborted. Check the scan in the scanner's UI before scanning again. After a confirmation typo, run `start` again with the same `viatar_id`. If the scan really failed, create a new one with the same preset and note the failed `viatar_id`; it is not a repeat |
| `start` exits 2 (ten minutes, not Ready)          | Check the scan in the scanner's UI. If it finishes, sync it; if not, count it as failed and scan again                                                                                                                                                                                                                                                                                                         |
| Scan stays incomplete                             | Wait a few minutes (the mesh may still be building), then Re-sync. If still incomplete, scan again                                                                                                                                                                                                                                                                                                             |
| Mesh has holes, missing parts or the person moved | Scan again with the same preset. Keep both, mark the first as not usable                                                                                                                                                                                                                                                                                                                                       |
| Wrong preset or wrong person's proband            | Scan again with the right one. Mark the wrong scan, do not delete it on the day                                                                                                                                                                                                                                                                                                                                |
| Repeat differs a lot from repeat 1                | One more repeat. Note it; do not drop scans to make the numbers agree                                                                                                                                                                                                                                                                                                                                          |
| Token rejected on sync                            | Check the pin first (step 2), then mint a new token, paste it into `VITRONIC_API_TOKEN` and run `vitronic:connect`; compare the printed prefix with the one written down                                                                                                                                                                                                                                       |
| No matching scan for the subject                  | Check the subject's `probandId` matches the proband the scan was made for                                                                                                                                                                                                                                                                                                                                      |
| `TLS_PIN_MISMATCH`                                | Stop. Find out why the certificate changed before going on                                                                                                                                                                                                                                                                                                                                                     |
| `--check` names a missing mesh                    | Re-sync that scan while the scanner is still on site                                                                                                                                                                                                                                                                                                                                                           |

## 10. Before leaving the site

- [ ] Every planned scan done, or the gap written on the sheet
- [ ] Scanner export copied to the encrypted disk
- [ ] `vitronic:reference-list -- --check` exits 0
- [ ] Session folder and list backed up together, off GitHub
- [ ] #614 updated with the number of people and scans only: no labels, ids or values
