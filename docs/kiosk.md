# Kiosk

`/kiosk` is the twin for a portrait screen in a public room: the 85-inch panel of the
OpenTwin sprint (WP3), 1080 × 1920 and up. It shows the synthetic demo body standing
full length and turning slowly, the title above it and the research line below.

It reads no person's data. The body is the ANNY demo mesh ([anatomy.md](anatomy.md)),
never a scan, so the page needs no sign-in, no unlock and no sidebar. It is always
dark, whatever the machine's theme. On a landscape screen (a laptop, a monitor) the
body stands on the left at full height and the beat sits beside it, since the body
above the beat would leave the beat too little room. Type and spacing follow the screen's height, so a 4K panel
(2160 × 3840) at a scale of one reads like a 1080 × 1920 one, only sharper.

## The day

Under the twin the kiosk plays the illustrative mock day
(`packages/query-tools/fixtures/mock-day.json`) in the kiosk-day shape
([kiosk-day.md](kiosk-day.md)), built on the server by `mockKioskDay`. Each beat is one
chart-kit card (`infrastructure/charts/kit`): the time and event as its label, the body
sentence as its sentence, the value line with its source (measured, derived, narrated,
or illustrative on the mock) as the kit's tag, and one chart
(`kiosk-beat-chart.ts`). Heart rate and glucose show every reading of that measure from the first of the day up
to the beat, as bars with the latest lit, from the illustrative readings behind the day
(`mockDayReadings`), so a rise to a peak reads as one; a chart never shows a single
point. The two numbers
above the bars are the reading before and this one, which is what "up" and "down" compare. A beat inside the night leads with the night ("Deep sleep · score 86") and shows
its stages and score, from the illustrative mock night beside the day
(`fixtures/mock-night.json`, not part of the kiosk-day contract); a narrated beat has no
chart. The body sentence drops the contract's "(placeholder, …)" threshold note, which is
for the people who set the rule, and says "above the limit" for "past the threshold"; the
tag says "worked out from synthetic readings" for "derived". The shared day keeps its own
words. The twin goes to the Organs view and lights the beat's organ, through the same
`beatFocus` as the twin page's day panel. The organs are the HuBMAP Human Reference Atlas for the body's
sex, one part per organ, so a beat lights its organ alone (the liver, not the whole
digestive system). BodyParts3D's vessels are fitted in, as in Your Day, since HRA's own run
only from the hips to the head. Without HRA installed, the kiosk falls back to BodyParts3D. A window's beat reads "Worth a look" with the
day panel's eye and a note beside it, never a colour alone. The one disclaimer on screen is the footer; each card carries its source as a tag. The kiosk stands on the same dark
stage as Your Day (`--stage-top`, `--stage-bottom`), and the cards scale up with the
screen's height so they read from a metre and a half.

Above the beat a strip runs from midnight to midnight with a tick per beat time: the
current one tall and solid, a worth-a-look time as a ring over a hatched band
(`kiosk-strip.ts`). Shapes, not colours, tell them apart. The strip only places the
times the day already wrote, and screen readers skip it because the beat says the same
in words.

## A visit

With nobody at the screen the kiosk runs its attract loop: the plain body turns on the
dark stage and the screen asks for a press. Like Your Twin it has two views only, Body
and Organs, and no see-through body. The first press sweeps a line down the body over
1.2 s, the skin cut away above it and the organs shown (a cross-fade with reduced
motion), and the day starts on its first beat; each press after that goes on a beat, and the
left arrow goes back one. A press on the last beat ends the day, and so does a minute
with no press (`IDLE_RESET_MS` in `features/digital-twin/kiosk/kiosk-session.ts`).
Either way the kiosk is back in the attract loop exactly as it started, the body
whole again. A line above the beat says what a press does ("Press anywhere for the
next moment", and on the last beat "Press to finish"); in the last ten seconds before the
reset it counts down instead, in a box, so nobody is surprised when the day goes away
(`kiosk-hint.ts`).

Nothing of a visit is kept. The session lives in memory only, no kiosk file touches
browser storage or cookies (a test reads them to check), and focus is let go on the way
back to the attract loop.

## Credits

Each model is credited while it is drawn, as `NOTICE` asks (`kiosk-credits.tsx`, fed by
`KioskTwin`'s `onShown`): the synthetic body beside its feet, the organs above the footer
line, and both while the line sweeps between them, either way. So the start screen
credits the body alone. If the organs do not load, the body stays and so does its credit;
a body that does not load has none. The body's credit lies over the stage and the
anatomy's keeps its room from the start, so the beat's card never moves for either.

## Triggers

A trigger is what presses: a function that sends an input (`press`, `back` or `reset`)
and returns a function that stops listening (`kiosk-trigger.ts`). The screen itself is
one, a press anywhere on it. The keyboard is another: Space, Enter and the right or down
arrow press, the left or up arrow go back, and Escape sends the kiosk straight back to
the attract loop, so a desk test, a USB button that sends a key, or staff at the screen
all work. The light ring on the kiosk's stand will be a third with the same shape, once
how it talks to the browser is decided.

## Voice

When the speech service runs on the machine (`VOICE_SIDECAR_URL`, see
[voice.md](voice.md)) and `KIOSK_VOICE=true` is set
([below](#voice-without-sign-in)), a microphone stands at the foot of the twin (#616,
`kiosk-voice.tsx`). Hold it, or hold M, speak and let go: the service on the same
machine writes the words down and the kiosk shows them. A hold ends by itself after 7
seconds, a second under the longest clip the kiosk's route takes. EN or DE beside it
picks the language. A named organ turns the twin to it ("show me my heart", "zeig mir mein
Herz"): a fixed word list in English and German (`kiosk-words.ts`), with no language
model, so it works with no network. Only whole words count, the first organ named wins,
and the twin goes back to the beat's own organ at the next press. The kiosk then
answers in a sentence, shown under the words and read aloud with a voice on the machine
itself, never one that speaks through a server (`kiosk-answer.ts`): the heart rate
or blood sugar at a time named, at the beat on screen or over the day, the night's
sleep, or the organ named. The figures are the day's illustrative readings and the answer says
so; a time named gets the closest reading, with that reading's own time. The answers are
fixed rules, with no language model. The local voice set up beside the speech service
([Piper](voice.md#a-local-voice-of-your-own-optional)) reads them; when it gives no
sound within 5 seconds, the browser's own voice on the machine does
(`use-kiosk-player.ts`). Without either the answer is shown only. Speaking keeps a visit
going like a press does, holding the microphone never moves the day on, and what was said
and the language picked are dropped on the way back to the attract loop, with any question
still being written down. The page asks
once, as it loads, whether voice is ready; without it the microphone is not drawn, so
start the speech service before the page.

### When someone calls for help

Before any topic or organ is looked for, what was heard goes through the check the chat
uses ([crisis-check.md](crisis-check.md)). "I think I am having a heart attack" then
gets where to call, not the heart. The chat leaves signs that need a doctor soon, such as
chest pain, to its model; the kiosk has none, so it gives those their fixed text too, and
it knows a few more words of its own (an ambulance, a shouted "heart attack", German for
a racing heart). The texts are the ones the Longevity Twin apps use in
Switzerland, in the language picked, with a line to tell the person at the stand.
When one question names an emergency and another danger, both helps are shown and read, the
ambulance first. A serious sign named with a danger gets its help too, unless the danger is an
emergency or an overdose.

The help is read aloud like an answer and stays for two minutes after the last sentence that named
a danger, or until the next press. That press only closes the help: it does not start the day or move it on. A small line
under the help says so, in the help's language, and is not read aloud; during the day it stands in
for "Press anywhere for the next moment."

While the help is up, any other question leaves it there and is not answered. A new danger is
answered together with the one before, by the chat's rule for earlier help: after "I want to die",
"I have chest pain" gets the crisis help first and then the serious sign; after violence, or danger
to someone else, the serious sign comes first. It is then read aloud again, and the two minutes
start again. Violence stays below one's own crisis, so with a serious sign three helps can stand
there at once. As the kiosk shows one answer at a time, it also makes sure that a new danger never
takes the most urgent numbers away. Help for an emergency stays first, and the new danger comes
below it. Help for an overdose stays as well. It names the ambulance and the crisis lines
itself, so only violence comes below it; an emergency named after it takes its place. A serious sign after either has the
same help read again. Nothing of this is kept once the help has gone.

The twin does not turn, and the screen does not repeat the person's words, since others in
the room can read it. A plain "help" gets the numbers to call too. A list cannot
catch everything, so someone should always be at the stand.

### Wake word

The kiosk can also listen for a phrase, so nobody needs to touch it: "Hey twin, show me
my heart" works like a hold of the microphone. It is off until the machine sets
`KIOSK_WAKE_WORD` (after `bun run wake-word:fetch`); `hey-buddy` is Hey Buddy's own
"Hey buddy" model, a stand-in until the "Hey twin" model trained for TwinLLM is pinned.
The phrase is heard in the browser by small models run on the processor
(`kiosk-wake-word.ts`, `packages/wake-word/`). Before it, the sound lives only in memory
(the models' rolling two seconds and the last 0.3 seconds), is overwritten as it goes and
never leaves the browser. Once the phrase is heard, the question is recorded from those
0.3 seconds (by then the phrase has been heard, so they hold its end or what came after,
never what came before) until the speaker stops, 7 seconds at most. It goes to the
speech service on the same machine and is answered as above. The speech service writes it
to a folder of its own for the length of the request and removes it when the request ends
(`scripts/voice/speech-sidecar.ts`), and one left by a crash when it next starts;
nothing is kept or logged. While an answer is read
aloud the phrase is not taken and nothing is recorded, so the kiosk does not wake itself. Every file comes from this app
(`/api/wake-word/`), so it needs no network.

While it listens the screen says so, always: "Listening for “Hey twin”" with a live dot,
and under it that only those words are listened for, nothing is recorded before them
and nothing is kept. Put up a printed sign at the stand that says the same.

### Voice without sign-in

The ordinary speech routes need a signed-in person, and the kiosk has none. So the kiosk
has two routes of its own, `POST /api/kiosk/voice/transcribe` and
`POST /api/kiosk/voice/speak` (`kiosk-speech-handlers.ts`), and sign-in stays as it is
for everyone else:

- They are off, and answer not found, unless the machine sets `KIOSK_VOICE=true`. Only
  the kiosk machine does.
- They answer only this machine: a loopback host, nothing forwarded, and from a browser
  only the same origin (the checks of `auth-off-request-guard.ts`). A sender chooses
  the Host header, so this holds only while the server listens on 127.0.0.1. Start
  the kiosk with `bun run start` (or `bun run dev`), which do; before answering, the
  routes try the server's own port on each of the machine's network addresses
  (`kiosk-loopback-check.ts`) and stay off if any answers.
- A clip must arrive within 5 seconds; a stalled upload is dropped, so it cannot
  keep the kiosk busy.
- Speak takes the key of one of the kiosk's fixed answers (`kioskAnswerKeySchema`),
  never text. The server builds the sentence from the key and the kiosk's own
  synthetic day, so nobody at the machine can make it say words of their own.
- A clip is at most 8 seconds of 16 kHz mono and is refused before the speech service
  if longer. One clip is written down at a time.
- For the whole machine, at most 12 clips and 30 answers a minute. Past that the route
  says the kiosk is busy, and the visitor taps instead.
- Audio and text pass through to the speech service on the same machine; nothing is
  kept or logged.

Chromium asks once for the microphone; on the kiosk machine
allow it for the page in advance (the `AudioCaptureAllowedUrls` policy), so no visitor
sees the question.

## Running it on the screen

The demo body has to be on the machine first (`bun run anatomy:fetch`, see
[anatomy.md](anatomy.md)). Then start the app and open the page full screen:

```sh
bun run build && bun run start
chromium --kiosk --noerrdialogs --disable-session-crashed-bubble \
  --incognito --disable-pinch --overscroll-history-navigation=0 \
  http://127.0.0.1:3000/kiosk
```

`--incognito` keeps nothing between browser starts. `--disable-pinch` and
`--overscroll-history-navigation=0` stop a visitor zooming the screen or swiping back
to an empty page; the page itself keeps a tap a press at once, with no long-press menu
and no grey tap flash. Without WebGL the page says so instead of showing the twin; a
lost WebGL context (a driver reset on a screen that runs all day) redraws the view.

The page needs no sign-in, so on a hosted deployment anyone with the address can open
it. It shows only the synthetic body and the mock day, and asks search engines to leave
it out (`kiosk-meta.ts`).
