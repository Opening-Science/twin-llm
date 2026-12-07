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
  notAdvice: "Ideas to try, not clinical advice",
  close: "Close Twin Recap",
  next: "Next card",
  back: "Previous card",
  pause: "Pause",
  play: "Play",
  save: "Save this card",
  saving: "Saving…",
  saveAgain: "Saved. Save again",
  personal:
    "Twin Recap uses the synthetic demo person for now. Your own wearables come next, behind the usual consent.",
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
  introNote: "Tap to go on. Hold to pause.",
  cardTitle: {
    headline: "The big one",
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
  nightsOver: (over: number, nights: number) => `${over} of ${nights} nights over 7 h`,
  overSeven: "Nights with seven hours or more asleep.",
  sleptLastNight: "Asleep last night.",
  averageSleep: (deep: string | null) =>
    deep === null
      ? "A night, on average."
      : `A night, on average. Deep sleep last night: ${deep}.`,
  lastNight: "Last night",
  heart: (hrv: number, change: number | null) =>
    change === null || change === 0
      ? `Resting heart rate on average. HRV ${hrv} ms.`
      : `Resting heart rate on average. HRV ${change > 0 ? "up" : "down"} ${Math.abs(change)} ms against the stretch before.`,
  restingLabel: "Resting",
  beforeLabel: "Before",
  hrvTrend: "HRV over the period",
  activity: (active: number) => `A day on average, with ${active} active minutes.`,
  stepsCaption: "Steps a day",
  stepsADay: (steps: string) => `${steps} steps a day`,
  walked: (distance: string) => `${distance} walked`,
  usualBed: "Usual",
  lastBed: "Last night",
  bedtimes: "Lights out",
  walks: (count: number) => `on ${plural(count, "walk", "walks")} with location on`,
  trailNote: "Synthetic route",
  rhythm: (bed: string, spread: number) =>
    `Lights out around ${bed}, give or take ${spread} minutes.`,
  persona: {
    steadyEarly: "Steady early riser",
    steadyLate: "Steady night owl",
    steady: "Even keel",
    driftingEarly: "Early, on most days",
    drifting: "Free spirit",
  },
  personaNote: "A light label from your sleep timing, nothing more.",
  moved: (label: string, up: boolean, amount: string) =>
    `${label} ${up ? "up" : "down"} ${amount}`,
  movedNote: "Against the stretch before",
  receiptsLine: "Month by month: sleep and steps.",
  tip: {
    earlier: "Try lights out 20 minutes earlier on three nights this week.",
    sameWake: "Keep the same wake time on weekends as on weekdays.",
    walk: "Add a 15-minute walk after lunch.",
    mealWalk: "Take a short walk after your biggest meal.",
    daylight: "Get ten minutes of daylight soon after you wake.",
  },
  shareNote: "Save this card and keep it, or share it.",
} as const;
