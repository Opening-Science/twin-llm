# The Mac app's server

The Mac app carries its own copy of this website's server and starts it on
this Mac. Two settings make that possible. Without them nothing changes.

## Standalone build: `TWINLLM_STANDALONE=1`

`TWINLLM_STANDALONE=1 bun run build` also writes `.next/standalone`: a
`server.js` with only the files the build traced (`next.config.ts`,
`nextConfigFor`). Turbopack traces the files the code reads at run time, so
the folder already holds the anatomy models, the docs, the skills and the
question set. It never holds `data/real`, evaluation runs or their answer
cache, or `.env` files (`STANDALONE_NEVER`), whatever a trace finds.

The app's packaging still copies `.next/static` and the `public` folder
beside the server, as Next's standalone output expects.

A file read through a path the tracer cannot follow makes it trace the whole
project. Mark such a path as the Lab's loaders do:
`join(/* turbopackIgnore: true */ root, …)`. The build warns
"Dynamic filesystem access causes tracing of the whole project" when one is
missed.

A production server refuses auth off (`AUTH_DISABLED`) on purpose, so the
standalone server does not yet start as the app runs it. That is the next
step (`TWINLLM_APP=1`), not part of these two settings.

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
