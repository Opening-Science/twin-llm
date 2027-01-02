# Voice

Ask by speaking and hear the answer, with no network: speech to text in, text to speech
out, in English and German (#615, #616). Listening runs in a separate process on this
machine, the speech sidecar. The app talks to it over HTTP on loopback and never imports
it, so the engines behind it can change without touching the app. Speaking uses the
browser's own voices by default, so nothing is downloaded for it
([Reading answers aloud](#reading-answers-aloud)).

Voice is off until `VOICE_SIDECAR_URL` is set. The address must be on this machine
(`localhost`, `127.0.0.1` or `[::1]`); anything else stops the app at startup, and the
client refuses it again before a request. A recording goes from the browser to the app and
from the app to the sidecar, and is never stored or logged on either side. The text it
turns into is a prompt like a typed one and follows the same rules
([providers.md](providers.md#what-leaves-the-host)).

| Setting                   | Default | Meaning                                             |
| ------------------------- | ------- | --------------------------------------------------- |
| `VOICE_SIDECAR_URL`       | unset   | The sidecar's root, such as `http://127.0.0.1:8095` |
| `VOICE_SIDECAR_TIMEOUT_S` | 30      | Longest wait for one transcript or one answer       |

## Contract

The types and limits live in `infrastructure/speech/contract.ts` and
`infrastructure/speech/wav.ts`; the client is `infrastructure/speech/sidecar-client.ts`.

### `GET /health`

```json
{
  "status": "ok",
  "stt": { "engine": "whisper.cpp", "model": "ggml-small-q5_1.bin" },
  "tts": null
}
```

`tts` is null when the sidecar only listens, which is the default. With a local voice set
up (below) it names the engine and the voice per language.

### `POST /v1/transcribe?language=en|de`

The body is a WAV file of 16-bit PCM, one channel, 16 kHz, at most 60 seconds
(`audio/wav`). The browser records, resamples and writes that shape; the app checks it
before sending. The language is the one the person picked, not a guess.

```json
{ "text": "Show me my heart.", "language": "en", "audioMs": 1820, "elapsedMs": 640 }
```

`audioMs` is the length of what was heard and `elapsedMs` the time the sidecar spent, so
each question records its own timings.

### `POST /v1/speak`

The body is `{ "text": "…", "language": "en" }`, at most 2,000 characters. The answer is
`audio/wav`, with the time spent in the `x-speech-elapsed-ms` header. Only a sidecar with
a local voice answers it; one that only listens answers 404 (`no_voice`).

### Errors

Every error is `{ "error": { "message": "<plain sentence>", "type": "…" } }`, status 400
for a request the sidecar will not take and 500 for its own failure. The cause goes to the
sidecar's log only. The app logs status and body to the server log and shows one sentence
per code:

| Code                   | Shown                                                              |
| ---------------------- | ------------------------------------------------------------------ |
| `SPEECH_OFF`           | Voice is not set up on this machine.                               |
| `SPEECH_SWITCHED_OFF`  | Voice is off. Check the Voice switch in Settings.                  |
| `SPEECH_NOT_LOCAL`     | Voice only runs on this machine, and its address points elsewhere. |
| `SPEECH_UNREACHABLE`   | The voice service is not running. Start it and try again.          |
| `SPEECH_TIMEOUT`       | The voice service took too long. Try a shorter question.           |
| `SPEECH_FAILED`        | The voice service could not handle that. Try again.                |
| `SPEECH_BAD_AUDIO`     | That recording could not be read. Try again.                       |
| `SPEECH_NOTHING_HEARD` | Nothing was heard. Hold the button while you speak.                |

## Set up and start the sidecar

The sidecar is `scripts/voice/serve.ts` over [whisper.cpp](https://github.com/ggml-org/whisper.cpp)
(MIT) for speech to text, run as a child process on the CPU. Nothing is downloaded until
you run the setup yourself:

```sh
bun run voice:setup  # asks before it downloads about 200 MB
bun run voice:serve  # http://127.0.0.1:8095
```

Then set `VOICE_SIDECAR_URL=http://127.0.0.1:8095` in `.env.local` and restart the app.
`bun run doctor` then has a Voice section: whether the engines are set up, whether the URL
is set and on this machine, and whether the sidecar answers, with its engine and any local
voice you set up.

`voice:setup` writes into `~/.local/share/twinllm-voice` (`--home` or `VOICE_HOME` to
change it) and needs git, cmake, a C++ compiler, curl and sha256sum. Everything it fetches
is pinned, and a file that does not match is deleted and the setup stops:

| Part         | Pin                                                                         | Licence |
| ------------ | --------------------------------------------------------------------------- | ------- |
| whisper.cpp  | v1.9.5, commit `d1be6fde`, built with `GGML_CUDA=OFF`                       | MIT     |
| Speech model | `ggml-small-q5_1.bin` (190 MB), SHA-256; `--model base` for the 60 MB model | MIT     |

The small model is the default because the base model's German is noticeably weaker. The
threads are the machine's cores, at most eight.

`voice:serve` listens on 127.0.0.1 only; the host is fixed and only `--port` changes. Each
request gets its own folder under the setup's `work/` for its audio, removed when the
request ends. The log has the call, the language and the timings, never the text or the
audio.

### A local voice of your own (optional)

The setup fetches nothing for speaking, and the repo never ships or downloads a speech
engine. [Piper](https://github.com/OHF-Voice/piper1-gpl) is GPL-3.0, and
[Kokoro](https://github.com/hexgrad/kokoro) falls back on espeak-ng, also GPL-3.0, for its
pronunciation. If you install one of them and its voices yourself, the sidecar can speak
with it, as a separate program with the text on its standard input, never linked. Set the
three settings of one before `voice:serve`:

| Setting           | Meaning                                                      |
| ----------------- | ------------------------------------------------------------ |
| `VOICE_PIPER_BIN` | The `piper` program, a path or a name on `PATH`              |
| `VOICE_PIPER_EN`  | An English voice model (`.onnx`, its `.onnx.json` beside it) |
| `VOICE_PIPER_DE`  | A German voice model                                         |

| Setting               | Meaning                                               |
| --------------------- | ----------------------------------------------------- |
| `VOICE_KOKORO_PYTHON` | The Python that Kokoro is installed in                |
| `VOICE_KOKORO_EN`     | An English voice file, such as `…/voices/af_heart.pt` |
| `VOICE_KOKORO_DE`     | A German voice file, such as `…/voices/thorsten.pt`   |

With none set the sidecar only listens. With some of an engine's three set, or with both
engines set, it stops and says so.

Piper runs its voice on ONNX Runtime, whose recent official builds (from 1.29 on macOS and
Linux) [send usage events to Microsoft](https://github.com/microsoft/onnxruntime/blob/main/docs/Privacy.md)
by default. The sidecar starts Piper with `ORT_DISABLE_TELEMETRY=1`, which turns that off.
Set it yourself when you run Piper by hand.

A Kokoro voice belongs to its model, so the sidecar looks for `config.json` and one `.pth`
file in the folder above `voices/`. Kokoro takes a while to load, so `voice:serve` starts
`python/voice/kokoro_worker.py` once, waits until both voices are loaded and keeps it
running; one answer is made at a time. When the browser goes away or stops an answer,
the app and the sidecar pass that on: one still waiting for its turn is left out, and one
being made is finished, because stopping it would mean loading the voices again. A worker that ends, or takes longer than a minute
over an answer, is started again for the next one. It runs on the CPU and never goes
online: Hugging Face is set to offline, and it stops when a model file or spaCy's
`en_core_web_sm` is missing, where Kokoro would download it. Kokoro cuts a text of more
than 510 phonemes short without saying so; the worker gives it at most 200 characters at a
time, and an answer that would still be cut fails instead.

The German voice needs the forks of `kokoro` and `misaki` that its model card names; the
packages on PyPI have no German. The Thorsten voice is a real person's, from recordings
given to the public domain.

## Timings

`bun run voice:time` times the sidecar on this machine for the kiosk trial (#615). It needs
a sidecar with a local voice of your own (above); one that only listens has nothing to
speak, so `voice:time` says so and stops. In the app, each spoken question and each answer
read aloud shows its own timings. For two fixed sentences per language it asks the sidecar
to speak the sentence, turns the voice's WAV into the 16 kHz input shape and asks the
sidecar to write it down again, so it needs no microphone and keeps no recording. It prints
one line per sentence and appends the same to `timings.jsonl` in the setup's folder
(`--out` to change it):

```text
de  speak 410 ms  heard 1650 ms of audio in 720 ms  total 1190 ms  "Zeig mir mein Herz."
```

`speak` and `heard … in` are the sidecar's own times, `total` the whole round trip, and
the quoted text is what speech to text heard of the spoken sentence, a quick check of both
engines and the voice. It talks only to a sidecar on loopback (`--url`, default
`http://127.0.0.1:8095`). The numbers above are an example of the format, not a
measurement.

## The app's routes

The browser never talks to the sidecar. It calls the app, which checks the request and
passes it on (`features/voice/`). All three need a signed-in person; the two that carry
speech sit behind the unlock gate like the chat. Each asks the person's "Voice" feature
switch first ([feature-switches.md](feature-switches.md#the-check)). Off means that the
status says off without asking the sidecar, and that a recording or a text is refused
before it is read. A switch that cannot be read counts as off.

| Route                                  | In                   | Out                                                        |
| -------------------------------------- | -------------------- | ---------------------------------------------------------- |
| `GET /api/voice/status`                | nothing              | `{ on, languages }`; `on` is false while voice is off      |
| `POST /api/voice/transcribe?language=` | the WAV              | `{ text, language, timings: { audioMs, sttMs, totalMs } }` |
| `POST /api/voice/speak`                | `{ text, language }` | `audio/wav`                                                |

`totalMs` is the whole request as the app saw it, so the three timings say how long the
person spoke, how long the sidecar took and what the route added. A failure is
`{ code, error }` with the sentence from the table above: 403 while the switch is off, 503
while voice is not set up or down, 504 on a timeout, 502 for the sidecar's own failure, 400
for a recording it cannot read and 422 when nothing was heard.

## Push to talk

When the sidecar answers, the chat's prompt bar shows a microphone button and the voice
language beside it (EN or DE, remembered in this browser; a German browser starts on DE).
Nothing about voice is drawn while it is off.

Hold the button, or hold Space or Enter on it, and speak; let go to send. Pressing it stops
any answer being read aloud, so the microphone does not record the app's own voice. A hold of
59 seconds sends itself, so it stays under the sidecar's limit, and leaving the page mid-hold
lets go of the microphone. The browser records with its own encoder, then decodes, mixes
down to one channel and resamples to 16 kHz before the upload (`infrastructure/speech/recorder.ts`), and lets go of the
microphone. The text goes out as a typed prompt would, on the models and mode the bar
shows; when it cannot (no model, a mode problem, answers still streaming) it waits in the
box. The hint line then says what took how long, such as "Heard 1.8s of German, written
down in 0.6s (0.7s in all)". A blocked or missing microphone, or a failure, is one
sentence beside the button.

## Reading answers aloud

The answer to a spoken question is read back once it is finished, in the language it was
asked in: the first finished answer of that turn with words to say, once. One that failed,
was stopped or is withheld is not read. Every other finished answer gets a Read aloud
button while voice is on, in the language picked on the prompt bar; pressed again it
stops. One answer plays at a time. Once an answer has started, "First words after 0.4s"
stays beside its button: the time from the press, or from the answer's end, until the
browser starts saying the first piece (the utterance's `start` event), the speaking half of
the timings #615 asks for.

An answer without a source is read only when such answers are shown. Both ways of
reading it then say first, in the language it is read in, "Not checked against your
records. Values in this answer may be invented." (`wordsToSpeak`,
`features/compare/unchecked-answers.ts`).

What is read is the answer's Answer section as words (`infrastructure/speech/spoken-text.ts`):
code, tables, images, web addresses and bracketed citation ids are left out, a link keeps
its words, and a heading or list item ends as a sentence. Numbers are said as a voice
would say them (`infrastructure/speech/spoken-units.ts`): a unit after a number becomes
words ("58 bpm" is "58 beats per minute", "Schläge pro Minute" in German), a range such
as 58–64 becomes "58 to 64" ("bis"), a blood pressure such as 118/76 mmHg becomes "118
over 76" ("zu"), and German gets a decimal comma. A unit not right after a number, and a
date such as 2026-11-18, stay as they are. It is read with the browser's own voices (the
Web Speech API, `infrastructure/speech/browser-speech.ts`), in pieces of whole sentences
of up to 400 characters, so nothing is downloaded and nothing goes to the sidecar. Only a
voice on this machine is used, en-GB or de-DE first, then any English or German one: some
browsers also offer voices that speak through their maker's servers, and those are never
picked. A browser with no such voice says so beside the button and reads nothing. Which
voices there are depends on the system; nothing is kept once it has played. A spoken turn
is known only to the open page; a reloaded thread is not read back on its own.

## The twin turns

After a spoken answer the chat's twin (the `/twin` card) turns to the organ it is about,
at the organs depth, lit as a click on it would be. The organ is the focus of a body twin
the answer drew itself, else the organ its words name first, else the question's
(`infrastructure/speech/organ-named.ts`, English and German, so "Herzfrequenz" is the
heart and "Nierenwerte" the kidneys). Only the organs the twin can focus on count: heart,
lungs, brain, liver, kidneys, pancreas (also for blood sugar and insulin) and blood
vessels (also for blood pressure). A closed card opens for it, unless the answer drew its
own body twin; an answer that names no organ leaves the twin as it is. After that the twin
is the person's again until the next spoken answer.

## Tests

`infrastructure/speech/fake-speech-sidecar.ts` serves the same contract on `127.0.0.1`
with fixed sentences ("Show me my heart." and "Zeig mir mein Herz.") and a short tone, and
records what it received; `listenOnly` makes it answer as a sidecar without a voice. Tests
and screenshots use it; nothing in them needs a model. The sidecar itself is tested with
stand-in engines (`scripts/voice/speech-sidecar.test.ts`) and with shell scripts in place
of `whisper-cli` and `piper` (`scripts/voice/engines.test.ts`). Kokoro has a stand-in
program (`scripts/voice/kokoro.test.ts`), and its worker is tested with a stand-in voice:
`cd python/voice && python3 -m unittest`.
