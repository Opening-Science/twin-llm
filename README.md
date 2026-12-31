# TwinLLM

Ask questions about health data with open models, side by side, and see which numbers each answer used.

TwinLLM is an open-source research app from the [Open Science Foundation](https://github.com/Opening-Science). It reads wearables, body scans and synthetic patient cohorts through [open-twin](https://github.com/Opening-Science/open-twin), lets one or up to three open models answer a question, and shows the tool calls and values behind every answer. It runs on your own computer, and your data stays there unless you choose otherwise.

[![CI](https://github.com/Opening-Science/twin-llm/actions/workflows/ci.yml/badge.svg)](https://github.com/Opening-Science/twin-llm/actions/workflows/ci.yml)
[![Licence: Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](LICENSE)
![Research use only](https://img.shields.io/badge/use-research%20only-lightgrey.svg)

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB">
  <img alt="Bun" src="https://img.shields.io/badge/Bun-000000?style=for-the-badge&logo=bun&logoColor=white">
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white">
  <img alt="Prisma" src="https://img.shields.io/badge/Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white">
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white">
  <img alt="Ollama" src="https://img.shields.io/badge/Ollama-000000?style=for-the-badge&logo=ollama&logoColor=white">
  <img alt="FHIR R4" src="https://img.shields.io/badge/FHIR_R4-E8562A?style=for-the-badge">
  <img alt="Python" src="https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white">
  <img alt="Blender" src="https://img.shields.io/badge/Blender-E87D0D?style=for-the-badge&logo=blender&logoColor=white">
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/chat-dark.png">
  <img src="docs/images/chat-light.png" alt="Three local models (qwen3:4b, qwen3:8b and a TwinLLM fine-tune) asked for a chart of a synthetic subject's heart rate. Each column lists the tools it called with their row counts, then its answer and an inline heart-rate chart; the Outputs panel on the right lists the three charts.">
</picture>

> **Research use only.** TwinLLM gives no medical advice and is not for diagnostic use. See [Intended use](#intended-use).

## What it does

- **Answers come from tools.** A model can't open the database. It calls a small set of closed, capped query tools (latest value, trend, baseline, sleep, HRV, two wearables compared, values around an event), and every call is written to a hash-linked audit log.
- **Four ways to ask.** Auto picks a specialist for each question. Basic gives one answer from one model, with no specialist. Specialists starts with one specialist picked for the question, and you can add up to two more. Compare puts the answers of two or three models or specialists side by side. Effort, from Quick to Ultra, sets whether a model thinks first, where it can, and how many calls it may make; Ultra adds a check of the numbers. [Chat modes](docs/chat-modes.md).
- **Population context on your machine.** Import IHME GBD 2023 results on Customize · Data; turn on "World disease figures" in Settings and chat reads them with `gbd_estimate`, the `/profile` skill builds a location or cause profile, and estimates can be drawn as a map by country or by state. Nothing is sent anywhere. [GBD](docs/gbd.md), [map coverage](docs/gbd-map-coverage.md).
- **Scheduled tasks.** Customize · Tasks runs a skill into a saved thread daily, weekly or every few hours, under the same rules as a typed question. Nothing is scheduled by default. [Scheduled tasks](docs/skills.md#scheduled-tasks).
- **Live public lookups, opt-in.** PubMed and Ensembl lookups are off until you switch each one on, never run with `LOCAL_ONLY=true` or in an incognito chat, and send the search terms, never your messages or stored values. [Live public lookups](docs/providers.md#live-public-lookups).
- **A Lab to check it.** `/lab` runs the self-checks behind the privacy claims, shows the status of long command-line jobs and the evaluation and benchmark results on this machine, and has a blind second rater for evaluation answers. [Lab](docs/lab.md), [second rater](docs/evaluation/second-rater.md).
- **Synthetic data to start.** A Synthea cohort ships with setup, so you can try everything without a real person's records. The first full evaluation runs, three local models on synthetic data, are in [`docs/research/eval-runs-2026-10.md`](docs/research/eval-runs-2026-10.md).

<p>
  <img src="docs/images/digital-twin-dark.png" width="49%" alt="The Digital Twin in dark mode: a synthetic demo body at the Skeleton depth with the anatomy panel.">
  <img src="docs/images/customize-light.png" width="49%" alt="Customize, Skills: the sections on the left, cards for the shipped skills with what each does and how many tools it may call, and a button to make your own.">
</p>
<p>
  <img src="docs/images/search-light.png" width="49%" alt="The search dialog: threads matching heart rate, with readable titles, then matching docs.">
  <img src="docs/images/connectors-dark.png" width="49%" alt="Customize, Connectors, in dark mode: Oura, Whoop, Google Health and BodyLoop with their setup status.">
</p>

## Run it locally

You need [Bun](https://bun.sh) 1.4, Node.js 26, PostgreSQL 16+ with [pgvector](https://github.com/pgvector/pgvector), Java 21 and [Ollama](https://ollama.com).

```bash
git clone https://github.com/Opening-Science/twin-llm.git
cd twin-llm
bun run setup:local
ollama pull qwen3:4b && ollama pull nomic-embed-text
bun run dev
```

`setup:local` checks what is missing, writes `.env.local`, creates the database, downloads the anatomy, the synthetic evaluation cohort and 60 synthetic demo people to explore, and ends with a checklist. It is safe to re-run. `bun run doctor` prints the same checks without changing anything. Open <http://localhost:3000>. Wearables, the 10,000-person cohort and everything else: [`docs/runbook.md`](docs/runbook.md).

## Privacy

Your data stays on your computer unless you choose otherwise. With `LOCAL_ONLY=true`, as setup writes it, the models, the search and the database all run on your computer. Third-party model services get synthetic data only. One setting, off by default, sends personal requests to our own model servers at Exoscale in Switzerland, for a pilot whose participants consented; no such server exists yet. Without `LOCAL_ONLY`, you can also point TwinLLM at an Ollama server on another computer, and your requests then go there.

What a chat model gets:

- the messages of your chat, what is open on screen (panels, chart, picked organ) and the instructions of a skill or specialist you run;
- short summaries of your linked wearables and body scan, and the twin notes you saved;
- the limited results of its tools: mostly values with units and dates, but also conditions, medications, genotypes, cells of a table you imported, the names and dates of your imports, and reference texts;
- a picture, only when you attach one to a question.

It never gets a scan mesh, and it can't open the database or your files itself. The model that suggests your first questions gets your setup answers and the names of your linked sources.

With your own data (`DATA_MODE=personal`):

- **Owner-only storage.** The server does not start unless its state folder, `.env.local` and scan folder are open to your OS user only and Postgres is reached on this computer.
- **Locked until you unlock it.** Personal data opens only after your passphrase; the key is held in the server's memory, and a recovery code is shown once.
- **Encrypted at rest.** The content of threads, answers, wearable and scan snapshots, genome reports, imports, twin notes and search vectors is stored encrypted (AES-256-GCM). Dates, counts and ids, for example, are not.
- **Consent before learning.** Nothing builds training sets, answer keys or evaluation runs from your data unless you grant that use; every use is off by default and can be withdrawn.
- **A record of what leaves.** Each request to an outside model, online lookup, wearable sync and thread export is recorded in a hash-chained ledger before it goes, and a request to a hosted model that holds identifiers from your own genome files is blocked.
- **Signed anchors.** A local Ed25519 key signs the heads of the audit chain and the ledger, and the Lab checks each chain against its latest anchor.
- **Private threads.** Threads open only for their owner, and incognito chats aren't saved. The log still notes each answer and what it read, without your words.

Wearable data starts in each maker's cloud. Each sync sends that maker your sign-in and the dates asked for, never your health data. What goes where: [`docs/providers.md`](docs/providers.md#what-leaves-the-host). How each protection works and what is not built yet: [`docs/privacy-design.md`](docs/privacy-design.md).

## How it works

![TwinLLM data flow: wearable, body-scan, guideline and knowledge, population, synthetic and genome lines run from their sources through sync, storage and tools into an open model, which writes the chat answer and runs the synthetic evaluation.](docs/diagrams/data-flow.svg)

Connectors bring data in as FHIR R4 observations (LOINC codes, UCUM units). A chat turn gives the model a fixed prompt and the query tools; its reply is parsed into a response document with evidence, reasoning, uncertainty and an answer class. More: [models](docs/models.md), [providers](docs/providers.md), [query tools](docs/query-layer.md), [anatomy](docs/anatomy.md), [kiosk](docs/kiosk.md), [evaluation](docs/evaluation/harness.md).

## Contributing

Contributions are welcome. Start with [`good first issue`](https://github.com/Opening-Science/twin-llm/labels/good%20first%20issue), read [`CONTRIBUTING.md`](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md), and report security issues privately as in [`SECURITY.md`](SECURITY.md). TwinLLM is maintained by [Peter Dike](https://github.com/CPD9) for the Open Science Foundation; please cite it with [`CITATION.cff`](CITATION.cff).

## Intended use

TwinLLM is experimental software for **research use only**: n-of-1 hypothesis generation and the evaluation of open language models on coded health data. It is not a medical device. Its answers, cited evidence, body-twin views and evaluation results must not be used for medical advice, diagnosis or diagnostic support, disease prediction, monitoring, triage, treatment or any other medical decision. Model output can be wrong even when it cites sources.

Regulatory status depends on actual functions and claims; a research label or the `not_for_diagnostic_use=true` flag does not exempt medical functionality, and `bun run lint:claims` is a floor, not a certificate. A deployment with real wearable, scan or genome data handles health data: operators are responsible for consent, data protection and ethics approval. Read open-twin's [intended use](https://github.com/Opening-Science/open-twin/blob/main/docs/INTENDED-USE.md) first. Our intended purpose and what would make TwinLLM a device: [`docs/clinical-research.md`](docs/clinical-research.md).

## Licence

[Apache-2.0](LICENSE) for TwinLLM's own work. The Open Science Foundation logo, the knowledge notes (CC BY 4.0), open-twin and open-twin-xr (MIT) and the anatomy assets keep their own terms; see [`NOTICE`](NOTICE).
