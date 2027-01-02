# The Mac app's server

The Mac app carries its own copy of this website's server and starts it on
this Mac. Three settings make that possible. Without them nothing changes.

## Standalone build: `TWINLLM_STANDALONE=1`

`TWINLLM_STANDALONE=1 bun run build` also writes `.next/standalone`: a
`server.js` with only the files the build traced (`next.config.ts`,
`nextConfigFor`). Turbopack traces the files the code reads at run time, so
the folder already holds the docs, the skills and the question set. Data
folders, evaluation runs and their answer cache, `.env` files and tests are
left out (`STANDALONE_NEVER`).

Next applies that list to pages and routes, but not to `instrumentation.ts`,
and it copies `.env` and `.env.production` by itself whatever the list says.
So `bun run build` then reads the folder itself
(`scripts/build/check-standalone.ts`) and fails, naming the paths, when it
holds anything but the folders the server uses: a dot folder such as
`.synthea`, `data/`, a `.env` file, a test, or a sign that the whole project
was copied. Do not ship a folder that failed this check.

The app's packaging still copies `.next/static` and the `public` folder
beside the server, as Next's standalone output expects.

A file read through a path the tracer cannot follow makes it trace the whole
project. Mark such a path as the Lab's loaders do:
`join(/* turbopackIgnore: true */ root, …)`. The build warns
"Dynamic filesystem access causes tracing of the whole project" when one is
missed.

Next's image optimizer is off in this build (`images.unoptimized`): it
writes a cache into `.next/cache`, which is inside the app's read-only
bundle, and every image is local, so it would gain nothing. Its library
(`sharp` and `@img/*`) is left out too, and the check fails if it is there.

## Launch key: `TWINLLM_LAUNCH_TOKEN`

When the app starts the server it sets `TWINLLM_LAUNCH_TOKEN` to a new random
key (64 characters) and puts the same value in its web view's cookie store as
`twinllm_launch` (HttpOnly, SameSite=Strict, Path=/) before the first page
loads. Every page and API route then answers only a request carrying that
cookie; any other gets a bare 403. So another program on this Mac, or a
browser tab, cannot use the server the app started.

- Checked first in `proxy.ts`, before the Synthea host and the auth-off
  checks, and again by the GBD upload route, which the proxy leaves out
  (`features/gbd/gbd-upload-gate.ts`).
- Compared as SHA-256 digests in constant time (`infrastructure/launch-token.ts`).
- The server never sets the cookie, and the key never goes in a URL.
- A key shorter than 32 characters is a mistake: every request is refused
  and the server logs it once.
- The proxy leaves out only Next's own files (`_next/*`), the site icon and
  the folders of `public/`, which are served without the cookie and hold
  nothing personal. It leaves them out by folder, not by how a path ends: a
  page such as `/docs/x.csv` still needs the cookie. `app-routes-launch.test.ts`
  fails if a page or route lands outside the proxy, or `public/` gains a
  folder the matcher does not name.
- As a second guard, every layout that reads data checks the cookie before
  its first read (`infrastructure/launch-gate.ts`), and draws nothing without it.
- Unset or empty, nothing changes.

## App mode: `TWINLLM_APP=1`

A production server refuses auth off (`AUTH_DISABLED`) on purpose. The app's
own server is the one exception, and only when it is held to this Mac and
this app. With `TWINLLM_APP=1` the server starts only if all of these hold
(`infrastructure/env.ts`); otherwise it names each one that fails, never the
key itself:

- `AUTH_DISABLED=true`: the app has no sign-in;
- `TWINLLM_LAUNCH_TOKEN` of at least 32 characters (above);
- `HOSTNAME` is `127.0.0.1`, `::1` or `localhost`, so no other machine
  reaches it;
- local only: `LOCAL_ONLY` is on by default, and `LOCAL_ONLY=false` is
  refused. So the model runs in Ollama on this Mac, and the PostHog,
  Arcjet and Clerk keys and `GBD_MCP_URL` are refused if set;
- not `ALLOW_AUTH_DISABLED_IN_PRODUCTION`, which is the Synthea host's.

The app should also pass `DATA_MODE`, `DATABASE_URL`, `TWINLLM_STATE_DIR`,
`VITRONIC_DATA_DIR` (its default is inside the bundle) and a fixed `PORT`,
so the wearables' sign-in addresses stay the same.

The app's server leaves out what is the website's only
(`infrastructure/website-only.ts`):

- the Lab (`/lab` and under it) and the public Synthea generator
  (`/synthea`, `/api/synthea`) are not found. The proxy answers 404 after
  the launch key, and the Lab and Synthea layouts and the generator's start
  route check again;
- the Lab's rating actions refuse to run;
- the menu, search and the agent page have no link to the Lab, and the menu has
  none to the kiosk, which has no way back in the app's one window;
- the activity feed does not watch the Lab's run folders. It still shows
  the viewer's other jobs, to the app's web view and to anything that
  sends the launch cookie.

Two parts of the server start other programs, and neither passes on the
launch key: Synthea's Java gets an environment of its own, and the Lab's
`git` check is not in the app. `app-mode-children.test.ts` fails if a new
one appears, until it is looked at.

## Links made on the phone: `/api/app/links`

The Mac holds every wearable link. A link made on the paired iPhone moves
to the Mac app over the paired channel, and the Mac app hands it to its
server, which stores it in the same connection table, sealed the same way,
as a link made on the Mac (`features/app-links`). The route answers only
in app mode (404 otherwise), behind the launch key and the vault gate, so
the Mac app sends both its launch cookie and the unlock cookie of its web
view.

- `POST /api/app/links` with
  `{"source":"oura"|"whoop"|"google-health","accessToken","refreshToken","expiresAt":ISO 8601,"scopes":[…]}`:
  - 201 `{"source","linkedAt"}`: stored, and one audit row
    `app.link.moved.<source>` written, with no token or scope in it;
  - 409 `{"reason":"already-linked","source","linkedAt"}`: that source is
    already linked here and stays as it is;
  - 503 `{"reason":"not-set-up","source"}`: this Mac has no app settings
    for that service, so it could neither seal nor sync the link, and the
    phone keeps it;
  - 423: the data is locked (the gate's answer), so the phone keeps the
    link and tries again;
  - 400 `{"reason":"bad-body"}`: anything else, naming no field.
- `GET /api/app/links` → `{"sources":[{"source","linkedAt"}],"accepts":[source]}`:
  what is linked here, and which services this Mac can take a link for.

Tokens are never logged or sent back. Scopes are checked but not stored:
the connection tables hold none. Nothing is fetched from the vendor when a
link arrives; the next sync uses it, and refreshes an expired access token.

## Readings from the phone: `/api/app/readings`

With Apple Health sharing on, the paired iPhone sends its readings to the Mac
app, which hands them to its server (`features/app-readings`). They are stored
as the person's own data, sealed as an import's rows are, in one standing
dataset, "Apple Health from your iPhone", that shows in Customize · Data and
can be deleted there ([personal-data.md](personal-data.md)). The route answers
only in app mode and for a person's own data (404 otherwise, so a demo install
collects nothing), behind the launch key and the vault gate.

- `POST /api/app/readings` with
  `{"batch":UUID,"start":true?,"observations":[{"code","codeSystem","display","value","unit","effectiveAt":ISO 8601,"effectivePrecision":"instant"|"day","sourceRef":"apple-health:…"}]}`,
  at most 2,000 readings and about 1 MB:
  - 200 `{"stored","replaced","unchanged","skipped"}`: new readings added, a
    resent day or sample with a new value replaced, the same one left, and
    readings in a code or unit this site does not store skipped; one audit
    row `app.readings.stored` with counts only;
  - 409 `{"reason":"removed"}`: the person deleted the shared readings, so
    nothing is stored and the phone switches sharing off; only a first
    share, `"start":true` (which may carry no readings), makes the dataset
    again;
  - 423: the data is locked (the gate's answer), so the phone tries again;
  - 400 `{"reason":"bad-body"}`: anything else, naming no field.

Batches for one person are stored one at a time, each in one transaction. A
retry is harmless: the batch id is not kept, and a resent reading meets its own
row. Nothing about a reading is logged or sent back.

## Anatomy files

A standalone build also writes `.next/standalone/anatomy-manifest.json`
(`scripts/anatomy/write-manifest.ts`, run by `bun run build`). It lists every
pinned anatomy file from the same list `bun run anatomy:fetch` uses
(`allPinnedFiles` in `packages/anatomy/pinned-files.ts`), so the two cannot
drift apart. Each entry has its `id`, `name`, `fileName` (inside the anatomy
dir), `url` (null when the file is not published), `sha256`, `bytes`,
`sizeIsCap`, `redirectHosts`, `attribution`, `licenceUrl` and `delivery`:

- `bundled`: the app ships it and copies it into `ANATOMY_DATA_DIR` at first
  run;
- `fetch`: the app downloads it from `url`, following a redirect only to a
  host in `redirectHosts`, reading no more than `bytes`, and keeps it only if
  its SHA-256 matches;
- `unavailable`: made on a developer's machine only (the fitted atlases), or
  held back: until its licence is settled (the Z-Anatomy nerves) or until a
  page draws it (none now). The app goes without it.

Which files ship inside the app, and which it may not download, are build
settings, not code, each a comma-separated list of ids:

- `TWINLLM_ANATOMY_BUNDLED`: shipped inside the app. Unset, none.
- `TWINLLM_ANATOMY_WITHHELD`: neither shipped nor downloaded. Unset, the
  default list (`WITHHELD_BY_DEFAULT`): the Z-Anatomy nerves, whose licence is
  not settled. A value replaces
  that list, so name the nerves in it too. Set empty, none. The website is not
  affected.

An id that names no file stops the build. Everything else with an address
is downloaded.

The Z-Anatomy nerves are CC BY-SA 4.0, a share-alike licence. They have a
download, but are held back by default, so the app goes without them;
putting them in the app is a licence decision.

The site reads one folder, `ANATOMY_DATA_DIR`. A missing file is a plain 404
from its route, and the page says the reference anatomy is not available,
without naming a command. Each model's credit shows wherever it is drawn, so
only the files present are credited.
