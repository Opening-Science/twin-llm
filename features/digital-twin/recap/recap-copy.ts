import { type RecapPeriod } from "./recap-model";

/**
 * Twin Recap's words (#1018), in one place. Plain, short, one message per
 * card. Never a medical claim: these are habits and numbers, and the steps
 * are ideas to try, not advice.
 *
 * The words follow whose recap it is: your own says "you", a subject's says
 * their first name ("Robin slept…"). A subject without a name reads "they";
 * that is the wording of everything a card saves or copies, so a name never
 * leaves the screen. Words for the person using the app ("Your guess", the
 * share sheet, the tips) stay "you" on every recap.
 */

export type RecapViewer =
  Readonly<{ kind: "own" }> | Readonly<{ kind: "subject"; name: string | null }>;

export const OWN_RECAP: RecapViewer = { kind: "own" };

/** A subject's recap with no name: the wording of saved and copied cards. */
export const UNNAMED_SUBJECT: RecapViewer = { kind: "subject", name: null };

/** "Robin" from a subject label: its first word, or null when it has none. */
export const firstName = (label: string | null | undefined): string | null =>
  label?.trim().split(/\s+/)[0] || null;

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** Night counts in words, so a saved card's caption carries no digit under Hide numbers. */
const NIGHTS: Readonly<Record<number, string>> = {
  7: "seven",
  10: "ten",
  14: "fourteen",
};

/** How a recap names its person, in the places a sentence needs them. */
const personOf = (viewer: RecapViewer) => {
  if (viewer.kind === "own") {
    return {
      own: true,
      subject: "you",
      Subject: "You",
      object: "you",
      Possessive: "Your",
      possessive: "your",
      // After the person was named once in a sentence.
      again: "your",
    };
  }
  const name = viewer.name;
  return {
    own: false,
    subject: name ?? "they",
    Subject: name ?? "They",
    object: name ?? "them",
    Possessive: name === null ? "Their" : `${name}'s`,
    possessive: name === null ? "their" : `${name}'s`,
    again: "their",
  };
};

export const recapCopy = (viewer: RecapViewer) => {
  const who = personOf(viewer);
  return {
    title: "Twin Recap",
    open: "Twin Recap",
    openNote: `${who.Possessive} habits and numbers, card by card`,
    synthetic: "Synthetic data · not clinical advice",
    own: "Your own wearable data · not clinical advice",
    subject: "Wearable data from a linked device · not clinical advice",
    unavailable:
      "Twin Recap could not open your data just now. Unlock again or reload the page.",
    notMedical: "Not clinical advice",
    /**
     * The footer of saved cards and copied text, which leave the app: the
     * on-screen line with TwinLLM before it. Real data is "personal", not
     * "your own", as someone else may read it.
     */
    shareFooter: "TwinLLM · Personal wearable data · not clinical advice",
    shareFooterSynthetic: "TwinLLM · Synthetic data · not clinical advice",
    notAdvice: "Ideas to try, not clinical advice",
    close: "Close Twin Recap",
    next: "Next card",
    back: "Previous card",
    pause: "Pause",
    play: "Play",
    save: "Save",
    saving: "Saving…",
    saveAgain: "Saved",
    notSaved: "Not saved. Try again",
    notShared: "Not shared. Try again",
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
    intro: (period: string) => `${who.Possessive} Twin Recap · ${period}`,
    introLine: (period: string) => `This is ${who.object}, these ${period}.`,
    introNote: "Tap to go on. Hold to pause.",
    cardTitle: {
      intro: "Twin Recap",
      headline: "The big one",
      guess: "Your guess",
      sleep: "Sleep",
      heart: "Heart",
      activity: "Activity",
      trail: `Where ${who.subject} moved`,
      pace: "Walking and running",
      rhythm: `${who.Possessive} rhythm`,
      movers: "What moved",
      receipts: "Receipts",
      steps: "Next steps",
      share: `${who.Possessive} recap`,
    },
    nightsOver: (over: number, nights: number) =>
      `${over} of ${nights} ${nights === 1 ? "night" : "nights"} over 7 h`,
    ofNightsOver: (nights: number) =>
      `of ${nights} ${nights === 1 ? "night" : "nights"}, ${who.subject} slept 7 hours or more.`,
    closing: `${who.Possessive} twin, these days.`,
    settings: "Settings",
    closeSettings: "Close settings",
    twinLabel: `${who.Possessive} twin`,
    stat: {
      nights: "Nights over 7 h",
      steps: "Steps a day",
      walked: "Walked",
      resting: "Resting bpm",
    },
    howWeGotThis: "How we got this",
    fromCard: (title: string) => `from ${title}`,
    overSeven: "Nights with seven hours or more asleep.",
    sleptLastNight: `${who.Subject} slept this long last night.`,
    averageSleep: (deep: string | null) =>
      deep === null
        ? `${who.Subject} slept this long on an average night.`
        : `${who.Subject} slept this long on an average night. Last night, ${deep} of it was deep sleep.`,
    lastNight: "Last night",
    heart: (resting: number | null, hrv: number | null, against: string) =>
      resting !== null && resting !== 0 && against
        ? `${who.Possessive} resting heart rate was ${Math.abs(resting)} bpm ${resting < 0 ? "lower" : "higher"} than ${against}.`
        : hrv !== null && hrv !== 0 && against
          ? `${who.Possessive} HRV was ${Math.abs(hrv)} ms ${hrv > 0 ? "higher" : "lower"} than ${against}.`
          : `${who.Possessive} average resting heart rate.`,
    restingLabel: "Resting",
    beforeLabel: "Before",
    hrvTrend: "HRV over the period",
    activity: (active: number) =>
      `${who.Possessive} daily average, ${active} minutes of it active.`,
    stepsCaption: "Steps a day",
    stepsADay: (steps: string) => `${steps} steps a day`,
    /** The activity card for a device with no steps: active minutes from workouts. */
    activeOnly: `${who.Possessive} daily average of active minutes, from ${who.again} workouts.`,
    activeCaption: "Active minutes a day",
    activeADay: (minutes: string) => `${minutes} active minutes a day`,
    walked: (distance: string, walks: number) =>
      `${who.Subject} walked ${distance} on ${walks} ${walks === 1 ? "walk" : "walks"}.`,
    usualBed: "Usual",
    lastBed: "Last night",
    bedtimes: "Lights out",
    /** What the bedtime bars show, for a saved card where no readout can explain them. */
    bedtimesNote: (nights: number, gap: boolean) =>
      `The last ${NIGHTS[nights] ?? "few"} nights, one bar each: a taller bar is a later night.${gap ? " A gap is a night with no record." : ""}`,
    walks: (count: number) => `on ${plural(count, "walk", "walks")} with location on`,
    trailNote: "Synthetic route",
    /** The trail card's note when its route came from imported GPX files. */
    trailNoteImported: who.own
      ? "Your route, from your GPX files"
      : `${who.Possessive} route, from imported GPX files`,
    onWalks: (walks: number) => `on ${walks} ${walks === 1 ? "walk" : "walks"}`,
    /** Under a saved route: its first and last 200 m are cut, so it never shows a front door. */
    routeTrimmed: "Start and end left out",
    globeObject:
      "A globe that turns and zooms down to a synthetic walk, then the walk drawn flat",
    globeObjectImported: `A globe that turns and zooms down to ${who.possessive} walk, then the walk drawn flat`,
    /** The Walking and running card's sentence; either speed may be missing, never both. */
    pace: (walk: string | null, run: string | null) =>
      walk !== null && run !== null
        ? `${who.Subject} walked at ${walk} and ran at ${run} on average.`
        : walk !== null
          ? `${who.Subject} walked at ${walk} on average.`
          : `${who.Subject} ran at ${run ?? ""} on average.`,
    paceWalking: "Walking",
    paceRunning: "Running",
    kmh: (speed: string) => `${speed} km/h`,
    paceCount: (count: number, kind: "walk" | "run") =>
      kind === "walk" ? plural(count, "walk", "walks") : plural(count, "run", "runs"),
    paceNote: "The demo body walks and runs; it is not recorded motion",
    paceObject: (clip: "walk" | "run") =>
      clip === "walk" ? "The demo body, walking" : "The demo body, running",
    // Each number keeps its unit on the same line ("3.4 km", "38 min"):
    // the spaces inside them do not break.
    latestWalk: (km: string, time: string | null) => {
      const distance = `${km}\u00a0km`;
      return time === null
        ? `Latest walk: ${distance}`
        : `Latest walk: ${distance} · ${time.replaceAll(" ", "\u00a0")}`;
    },
    rhythm: (bed: string, spread: number) =>
      `${who.Possessive} lights went out around ${bed}, give or take ${spread} minutes.`,
    persona: {
      steady: "Steady sleeper",
      earlyToBed: "Early to bed",
      nightOwl: "Steady night owl",
      shifting: "Shifting nights",
    },
    personaNote: `A pattern in ${who.possessive} data, not clinical advice.`,
    /** What moved, on a saved card under its label: the change and what it is against. */
    movedLine: (up: boolean, amount: string, against: string) =>
      `${up ? "Up" : "Down"} ${amount} against ${against}.`,
    /** Next steps, on a saved card: the footer already says it is not clinical advice. */
    oneIdea: "One idea to try.",
    moved: (label: string, up: boolean, amount: string) =>
      `${label} ${up ? "up" : "down"} ${amount}`,
    movedNote: `Against ${who.possessive} own earlier days`,
    againstPrevious: (days: number) =>
      days === 1 ? "the day before" : `${who.again} previous ${days} days`,
    againstFirstMonth: `${who.again} first month in this period`,
    againstWeek: `${who.again} 7-day average`,
    sameAs: (against: string) => `The same as ${against}.`,
    moreOrFewer: (count: number, more: boolean, noun: string, against: string) =>
      `${count} ${more ? "more" : "fewer"} ${count === 1 ? noun.replace(/s$/, "") : noun} than ${against}.`,
    minutesMoreOrLess: (minutes: number, more: boolean, against: string) =>
      `${minutes} min ${more ? "more" : "less"} than ${against}.`,
    guessQuestion: `Which night did ${who.subject} sleep longest?`,
    guessPrompt: "Tap your guess.",
    guessRight: "Right.",
    guessWrong: "Not this time.",
    longestNight: (amount: string) => `${who.Possessive} longest night: ${amount}.`,
    receipt: {
      open: "Receipt",
      close: "Close receipt",
      title: (card: string) => `Receipt · ${card}`,
      by: { day: "By day", week: "By week", month: "By month", compared: "Compared" },
      /** The pace card's breakdown follows one kind only: say which. */
      paceBy: (by: string, kind: "walk" | "run") =>
        `${by}, ${kind === "walk" ? "walking" : "running"}`,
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
        gpx: `${who.Possessive} imported GPX walks`,
        demoPace: "Synthetic walks and runs (demo)",
        whoopPace: "WHOOP workouts with distance",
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
      walkingSpeed: "Average walking speed",
      runningSpeed: "Average running speed",
      runs: "Runs",
      paceCoverage: (walks: number, runs: number, whoop: boolean) =>
        `${plural(walks, "walk", "walks")} and ${plural(runs, "run", "runs")}, over ${whoop ? "moving time; a workout over its whole length" : "moving time"}`,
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
    /** Names how the receipts' bars are grouped, which follows the period's length. */
    receiptsLine: (by: "day" | "week" | "month") =>
      `${by === "day" ? "Day by day" : by === "week" ? "Week by week" : "Month by month"}: sleep and steps.`,
    // Your own ideas are put to you; a subject's name no one, as they are not the reader.
    tip: who.own
      ? {
          earlier: "Try lights out 20 minutes earlier on three nights this week.",
          sameWake: "Keep the same wake time on weekends as on weekdays.",
          walk: "Add a 15-minute walk after lunch.",
          mealWalk: "Take a short walk after your biggest meal.",
          daylight: "Get ten minutes of daylight soon after you wake.",
          keep: "Keep doing the one habit that felt best these days.",
        }
      : {
          earlier: "Lights out 20 minutes earlier on three nights this week.",
          sameWake: "The same wake time on weekends as on weekdays.",
          walk: "A 15-minute walk after lunch.",
          mealWalk: "A short walk after the biggest meal.",
          daylight: "Ten minutes of daylight soon after waking.",
          keep: "Keep doing the one habit that felt best these days.",
        },
    shareNote: "Send this card with your phone's share sheet",
    speedLabel: "Playback speed",
  } as const;
};

export type RecapCopy = ReturnType<typeof recapCopy>;

/** The words of your own recap, and of every place that is not about one person. */
export const RECAP_COPY: RecapCopy = recapCopy(OWN_RECAP);
