# TwinLLM site

The project page for TwinLLM, published to GitHub Pages at
<https://opening-science.github.io/twin-llm/> by `.github/workflows/pages.yml`.

It is built with the Open Science Foundation website harness on its Astro path:
Astro, Vue 3 and Tailwind 4. `app/`, `design/`, `scripts/`, `.agents/`, `AGENTS.md`, `LICENSE` and `REUSE.toml` are
copied unchanged from `web-harness/starter` in
[Open-Science-Foundation-brand-guide](https://github.com/Opening-Science/Open-Science-Foundation-brand-guide)
at commit `0395ce4e33a175b118f3faa9bad7d0769c2ec689` (harness 0.2.0). Do not edit
them here; recopy from a reviewed harness release. `src/` is this site's own.

Two lines differ from the harness, to satisfy this repository's code scanning,
and should go upstream before the next recopy:

- `scripts/design-check.mjs`: the `<script>` block match ignores case and
  accepts any closing tag form.
- `scripts/design-policy.mjs`: `clean` strips comments until nothing changes.

## Run it

```bash
cd site
npm ci
SITE_BASE=/ npm run dev
```

`SITE_BASE=/` serves the page at the root, where the harness stylesheet finds
the fonts at `/fonts/`. GitHub Pages serves it under `/twin-llm/`.

## Checks

```bash
npm run verify
```

This runs the harness gates in order: `design:check`, `design:tokens:check`,
`astro check` and the build with its output check. Then look at the page at
1440px and 390px, as `design/VISUAL-VERIFICATION.md` describes.

## Fonts and logo

Selecta and ABC Diatype Semi Mono are licensed fonts and never go into git.
For a local check, put the WOFF2 files in `public/fonts/` (ignored). The
published site falls back to system fonts until a web licence and a way to
supply the files at build time are settled.

The logo in `public/logo/` is the foundation's transparent render from the
brand guide, under its own asset licence (see the `.license` file next to it).
It links to <https://opening.science>.

## Adding design elements

Pages use only the harness's admitted components and theme. A new element,
such as a site header or an answer-card picture, goes through the harness's
design-extend process in `.agents/skills/design-extend/SKILL.md`, with two
approvals before it ships.
