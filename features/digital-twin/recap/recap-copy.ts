import { type RecapPeriod } from "./recap-model";

/**
 * Twin Recap's words (#1018), in one place. Plain, short, one message per
 * card. Never a medical claim: these are habits and numbers, and the steps
 * are ideas to try, not advice.
 */

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export const RECAP_COPY = {
  title: "Twin Recap",
  open: "Twin Recap",
  openNote: "Your habits and numbers, card by card",
  synthetic: "Synthetic demo data · not clinical advice",
  own: "Your own wearable data · not clinical advice",
  subject: "Wearable data from a linked device · not clinical advice",
  unavailable:
    "Twin Recap could not open your data just now. Unlock again or reload the page.",
  notMedical: "Not clinical advice",
  shareFooter: "TwinLLM · personal data, not clinical advice",
  notAdvice: "Ideas to try, not clinical advice",
  close: "Close Twin Recap",
  next: "Next card",
  back: "Previous card",
  pause: "Pause",
  play: "Play",
  save: "Save",
  saving: "Saving…",
  saveAgain: "Saved",
  periodsLabel: "Period",
  cardsLabel: "Cards",
  periodWord: {
    "1d": "last day",
    "7d": "last 7 days",
    "10d": "last 10 days",
    "30d": "last 30 days",
    "3m": "last 3 months",
    "6m": "last 6 months",
  } satisfies Record<RecapPeriod, string>,
  periodChip: {
    "1d": "1d",
    "7d": "7d",
    "10d": "10d",
    "30d": "30d",
    "3m": "3m",
    "6m": "6m",
  } satisfies Record<RecapPeriod, string>,
  intro: (period: string) => `Your Twin Recap · ${period}`,
  introLine: (period: string) => `This is you, these ${period}.`,
  introNote: "Tap to go on. Hold to pause.",
  cardTitle: {
    intro: "Twin Recap",
    headline: "The big one",
    guess: "Your guess",
    sleep: "Sleep",
    heart: "Heart",
    activity: "Activity",
    trail: "Where you moved",
    rhythm: "Your rhythm",
    movers: "What moved",
    receipts: "Receipts",
    steps: "Next steps",
    share: "Your recap",
  },
  nightsOver: (over: number, nights: number) =>
    `${over} of ${nights} ${nights === 1 ? "night" : "nights"} over 7 h`,
  ofNightsOver: (nights: number) =>
    `of ${nights} ${nights === 1 ? "night" : "nights"}, you slept 7 hours or more.`,
  closing: "Your twin, these days.",
  settings: "Settings",
  closeSettings: "Close settings",
  twinLabel: "Your twin",
  stat: {
    nights: "Nights over 7 h",
    steps: "Steps a day",
    walked: "Walked",
    resting: "Resting bpm",
  },
  howWeGotThis: "How we got this",
  fromCard: (title: string) => `from ${title}`,
  overSeven: "Nights with seven hours or more asleep.",
  sleptLastNight: "You slept this long last night.",
  averageSleep: (deep: string | null) =>
    deep === null
      ? "You slept this long on an average night."
      : `You slept this long on an average night. Last night, ${deep} of it was deep sleep.`,
  lastNight: "Last night",
  heart: (resting: number | null, hrv: number | null, against: string) =>
    resting !== null && resting !== 0 && against
      ? `Your resting heart rate was ${Math.abs(resting)} bpm ${resting < 0 ? "lower" : "higher"} than ${against}.`
      : hrv !== null && hrv !== 0 && against
        ? `Your HRV was ${Math.abs(hrv)} ms ${hrv > 0 ? "higher" : "lower"} than ${against}.`
        : "Your average resting heart rate.",
  restingLabel: "Resting",
  beforeLabel: "Before",
  hrvTrend: "HRV over the period",
  activity: (active: number) => `Your daily average, ${active} minutes of it active.`,
  stepsCaption: "Steps a day",
  stepsADay: (steps: string) => `${steps} steps a day`,
  /** The activity card for a device with no steps: active minutes from workouts. */
  activeOnly: "Your daily average of active minutes, from your workouts.",
  activeCaption: "Active minutes a day",
  activeADay: (minutes: string) => `${minutes} active minutes a day`,
  walked: (distance: string, walks: number) =>
    `You walked ${distance} on ${walks} ${walks === 1 ? "walk" : "walks"}.`,
  usualBed: "Usual",
  lastBed: "Last night",
  bedtimes: "Lights out",
  walks: (count: number) => `on ${plural(count, "walk", "walks")} with location on`,
  trailNote: "Synthetic route",
  trailNoteOwn: "Your route, from your GPX files",
  trailNoteSubject: "Their route, from imported GPX files",
  onWalks: (walks: number) => `on ${walks} ${walks === 1 ? "walk" : "walks"}`,
  globeObject:
    "A globe that turns and zooms down to a synthetic walk, then the walk drawn flat",
  globeObjectOwn:
    "A globe that turns and zooms down to your walk, then the walk drawn flat",
  globeObjectSubject:
    "A globe that turns and zooms down to their walk, then the walk drawn flat",
  latestWalk: (km: string, time: string | null) =>
    time === null ? `Latest walk: ${km} km` : `Latest walk: ${km} km · ${time}`,
  rhythm: (bed: string, spread: number) =>
    `Your lights went out around ${bed}, give or take ${spread} minutes.`,
  persona: {
    steady: "Steady sleeper",
    earlyToBed: "Early to bed",
    nightOwl: "Steady night owl",
    shifting: "Shifting nights",
  },
  personaNote: "A pattern in your data, not clinical advice.",
  moved: (label: string, up: boolean, amount: string) =>
    `${label} ${up ? "up" : "down"} ${amount}`,
  movedNote: "Against your own earlier days",
  againstPrevious: (days: number) =>
    days === 1 ? "the day before" : `your previous ${days} days`,
  againstFirstMonth: "your first month in this period",
  againstWeek: "your 7-day average",
  sameAs: (against: string) => `The same as ${against}.`,
  moreOrFewer: (count: number, more: boolean, noun: string, against: string) =>
    `${count} ${more ? "more" : "fewer"} ${count === 1 ? noun.replace(/s$/, "") : noun} than ${against}.`,
  minutesMoreOrLess: (minutes: number, more: boolean, against: string) =>
    `${minutes} min ${more ? "more" : "less"} than ${against}.`,
  guessQuestion: "Which night did you sleep longest?",
  guessPrompt: "Tap your guess.",
  guessRight: "Right.",
  guessWrong: "Not this time.",
  longestNight: (amount: string) => `Your longest night: ${amount}.`,
  receipt: {
    open: "Receipt",
    close: "Close receipt",
    title: (card: string) => `Receipt · ${card}`,
    by: { day: "By day", week: "By week", month: "By month", compared: "Compared" },
    noData: "No data",
    sourceLabel: "Source",
    coverageLabel: "Coverage",
    coverage: (count: number, total: number, noun: "nights" | "days") =>
      `${count} of ${total} ${total === 1 ? noun.slice(0, -1) : noun}`,
    walkCoverage: (walks: number, days: number) =>
      `${walks} ${walks === 1 ? "walk" : "walks"} with location on, in ${days} days`,
    source: {
      ring: "Synthetic ring (demo)",
      sensor: "Synthetic glucose sensor (demo)",
      location: "Synthetic phone location (demo)",
      gpx: "Your imported GPX walks",
    },
    averageAsleep: "Average asleep",
    nightsOver: "Nights over 7 h",
    deepLastNight: "Deep sleep last night",
    resting: "Resting heart rate",
    hrv: "HRV",
    restingBefore: (against: string) => `Resting heart rate, ${against}`,
    steps: "Steps a day",
    active: "Active minutes a day",
    distance: "Distance walked",
    walks: "Walks",
    usualBed: "Usual lights out",
    spread: "Give or take",
    gap: "Gaps are left as gaps, never filled in.",
    sevenHours: "Why 7 h",
    sevenHoursSource: "a common sleep guideline",
  },
  speed: (rate: number) => `Speed ${rate}×`,
  hideNumbers: "Hide numbers",
  hideNote: "Saved and shared cards keep their words and drop the numbers",
  showNumbers: "Show numbers",
  shareCard: "Share",
  copyText: "Copy text",
  copied: "Copied",
  preparing: "Preparing…",
  shareFailed: "Couldn't share. Try Save",
  receiptsLine: "Month by month: sleep and steps.",
  tip: {
    earlier: "Try lights out 20 minutes earlier on three nights this week.",
    sameWake: "Keep the same wake time on weekends as on weekdays.",
    walk: "Add a 15-minute walk after lunch.",
    mealWalk: "Take a short walk after your biggest meal.",
    daylight: "Get ten minutes of daylight soon after you wake.",
    keep: "Keep doing the one habit that felt best these days.",
  },
  shareNote: "Send this card with your phone's share sheet",
  speedLabel: "Playback speed",
} as const;
