# Offline street map (Where you moved, `?map=1`)

Twin Recap's Where you moved card draws the walk as a line on its own by default. With `?map=1` in the address, it draws the walk over a street map instead. The map is read from a city extract on this machine: no tile server, map API, font CDN or sprite CDN is asked, so the walk's area never leaves the machine. The map files are not in git.

## What it needs

All of it goes in `data/maps/` (gitignored). The app serves it from `/api/maps/…`, reading the extract in byte ranges.

| File                                                                                                | What                                                                             | Size                  |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------- |
| `data/maps/zurich.pmtiles`                                                                          | Zürich (8.44–8.63 E, 47.32–47.44 N), zoom 0–15, cut from a Protomaps daily build | about 15 MB           |
| `data/maps/fonts/Noto Sans {Regular,Medium,Italic}/{0-255,256-511,512-767,7680-7935,8192-8447}.pbf` | Latin glyphs for street names                                                    | about 1.3 MB together |
| `data/maps/fonts/OFL.txt`                                                                           | the fonts' licence                                                               | 4 KB                  |
| `data/maps/sprites/v4/dark*.{json,png}` and `sprites/LICENSE-tangrams-icons.txt`                    | map icons and their licence (not drawn yet)                                      | about 0.1 MB          |

MapLibre's worker script is served from its own package (`node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs`), so it needs no download.

## Fetching the city extract

1. Download the `pmtiles` command-line tool (go-pmtiles) for your machine from https://github.com/protomaps/go-pmtiles/releases into an empty folder. Check the zip's SHA-256 against the digest GitHub shows for that file. The Darwin arm64 zip of v1.31.2 is 16.0 MB, `sha256:40528f7f616fcbf91207cd48c8fc023d213f6d86c0cbf1f748732803d1880f3d`.
2. Look up the latest build at https://build-metadata.protomaps.dev/builds.json (for example `20261221.pmtiles`; the whole planet is about 140 GB, but only the box below is fetched).
3. Check the size first, then cut the box:

   ```bash
   pmtiles extract https://build.protomaps.com/20261221.pmtiles /dev/null --bbox=8.44,47.32,8.63,47.44 --maxzoom=15 --dry-run
   pmtiles extract https://build.protomaps.com/20261221.pmtiles data/maps/zurich.pmtiles --bbox=8.44,47.32,8.63,47.44 --maxzoom=15
   ```

   On 21 December 2026 the dry run reported 15 MB, and the file came to 14.7 MB. Its metadata gives Protomaps Basemap 4.15.2, Planetiler 0.10.2 and OpenStreetMap data of 21 December 2026.

   The extract is a database derived from OpenStreetMap, under the ODbL 1.0. Keep it out of git and out of any app bundle: shipping it would mean distributing an ODbL database, which brings share-alike terms.

## Fetching the fonts and icons

They come from https://github.com/protomaps/basemaps-assets: `fonts/OFL.txt`, the five Latin ranges listed above of `fonts/Noto Sans Regular`, `Noto Sans Medium` and `Noto Sans Italic`, and `sprites/v4/dark.json`, `dark.png`, `dark@2x.json` and `dark@2x.png`. The icons' licence is https://github.com/tangrams/icons/blob/master/LICENSE.md, saved as `sprites/LICENSE-tangrams-icons.txt`. Taking all three fonts in full would be 10.4 MB.

## Credits

The map shows "© OpenStreetMap contributors" in its corner, linked to https://www.openstreetmap.org/copyright. A saved or shared picture of the map must keep it. Licences: `NOTICE`, "OpenStreetMap and the offline street map".

## Another city

The extract only covers Zürich, where the synthetic demo walks are. A person who walks elsewhere would need their own city's extract, fetched once, and the box should cover a whole city so that it does not give away the walk. This is not built yet.

## The synthetic street walks

`scripts/make-zurich-street-walks.ts` reads the streets from the local extract, splits them where they cross (the map merges each street into long lines), and joins waypoints around Hottingen by shortest paths into closed loops. Pavements and crossings are left out, because they run a few metres beside the street they belong to and a loop on them looks off the drawn street; every point of every loop is within 2 m of a street or footway line in the extract (checked every 5 m on 21 December 2026). It writes `features/digital-twin/recap/zurich-street-walks.json` (loops of about 2 to 6 km; the demo uses the one closest to each walk's length) and `tests/fixtures/gpx/zurich-street-walk.gpx` (the 2 km loop). Nobody walked them. Both are derived from OpenStreetMap data and carry its ODbL note.
