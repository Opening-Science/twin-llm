import {
  BASELINE_MIN_NIGHTS,
  BASELINE_WINDOW_DAYS,
} from "@/packages/query-tools/replay/baseline";

/**
 * Copy for the Digital Twin page frame: section titles, one note per section
 * and the Sources lines. In one place so `lint:claims` checks it. Each line
 * says where data comes from, never what it means for a person.
 */
export const PAGE_TITLE = "Body";
export const YOUR_DAY = "Your Day";
export const TWIN_REPLAY_COPY = {
  open: "Twin Replay",
  openNote: "Replay a day or a range of days on your twin",
  close: "Close replay",
  closeNote: "Back to Your Twin",
} as const;
export const BODY_TWIN = "Body twin";
export const BODY_TWIN_NOTE =
  "Reference anatomy and lab values on a 3D body. It isn't a verdict on anyone's health.";
export const TWIN_HERO_COPY = {
  controls: "3D viewer controls",
  referenceUnavailable:
    "Reference anatomy is unavailable. Showing the model from Your Twin.",
  retry: "Try again",
} as const;
export const SOURCES_NOTE = "Where this twin's data comes from.";
export const GENOME_TWIN = "Genome twin";
export const GENOME_NOTE =
  "Your released Ark report, the slot inventory and recent reads. The helix is decorative.";
/** Also shown while the Ark is read and when it cannot be, so it never says that a person has no data. */
export const GENOME_EMPTY = "There's no genome report to show here.";

/** The rsid-genotypes run and its released report. */
export const GENOME_REPORT_COPY = {
  title: "rsID genotypes",
  note: "Runs the rsid-genotypes app on your Ark. It reads up to eleven public CPIC / PharmGKB sites, each one you switch on, and releases only their recorded genotypes after you review the report on your phone. The report stays on this machine.",
  run: "Run on Ark",
  runAgain: "Run again",
  empty: "No report from your own DNA yet.",
  otherTitle: "Other reports from your Ark",
  unmarkedBadge: "Not marked",
  unmarkedNote:
    "Is this report from your own DNA or from a test genome? It counts as yours, here and in the chat, only if you mark it as your own. If it's from someone you know, leave it unmarked.",
  testBadge: "Test genome",
  testNote: "This report is from a test genome, not your DNA. It doesn't count as yours.",
  markOwn: "My own DNA",
  markTest: "A test genome",
  markOwnAgain: "Mark as my own DNA",
  markTestAgain: "Mark as a test genome",
  markFailed: "The mark couldn't be saved. Try again.",
  loadFailed: "Your reports couldn't be loaded. Reload the page.",
  earlierChats:
    "Earlier chats don't change and may still count this report as your DNA. Start a new chat for new questions.",
  approveTitle: "Waiting for your phone",
  steps: [
    {
      title: "Approve on your phone",
      body: "Approve the run in Ark Companion within 5 minutes, and switch on the sites you want read.",
    },
    {
      title: "Review and release the report on your phone",
      body: "Once the app ends, read the report and release it within 10 minutes. Nothing reaches this machine until you do.",
    },
  ],
  approveNote: "Keep this tab open and the Ark Hub tab closed.",
  noCall: "no call",
  notGranted: "not granted",
  notGrantedNote:
    "Not granted: the site was switched off at approval or is not on the Ark. The app cannot tell which.",
  tableCaption: "Recorded genotypes at the eleven panel sites",
} as const;

export const SOURCE_LABEL = {
  body: "Body",
  biomarkers: "Biomarkers",
  vitals: "Live vitals",
} as const;

export const SOURCE_TEXT = {
  demoBody: "Synthetic ANNY body, not a person.",
  scans: "BodyLoop scans of this subject.",
  demoBiomarkers: "Lab values of a synthetic cohort person, not of this body.",
  selfBiomarkers: "Your connected wearables.",
  demoVitals: "Vitals of a synthetic cohort person.",
  selfVitals: "Your connected wearables.",
  otherVitals: "Their own linked WHOOP.",
} as const;

/** One plain sentence per missing source, so no part of the page is a blank box. */
export const EMPTY_TEXT = {
  scans: "No scans for this subject yet.",
  biomarkers: "No biomarker values for this subject.",
  biomarkersFailed: "Could not load biomarker values.",
  vitals: "No vitals for this subject.",
} as const;

/** Your Day: the replay clock and seek bar, date picker, viewer and charts. */
export const YOUR_DAY_COPY = {
  loadingDay: "Loading your day",
  clock: "Replay Clock",
  calendar: "Days",
  phone: {
    seeStages: "See last night's sleep stages",
    rows: "Today's measures",
    close: "Close",
  },
  calendarSentence: (day: string) => `Replaying ${day}.`,
  calendarHint:
    "Arrow keys move between days, Up and Down a week; Enter replays the day.",
  replayTitle: "Daily replay",
  replay: {
    noDemoDay: "No synthetic replay data for this date.",
    noData: "No replay data",
    demoData: "Synthetic data",
    play: "Play",
    pause: "Pause",
    replay: "Replay",
    speed: "Replay speed",
    speedDefault: "Slow",
    speedFast: "Fast",
    seek: "Seek replay time",
    seekTo: "Seek to",
    noActiveEvent: "No active event",
    eventTypes: "Event types",
    noEvents: "No events for this day.",
    kinds: {
      workout: "Workout",
      activity: "Activity",
      sleep: "Sleep",
      heart: "Heart rate",
      glucose: "Glucose",
    },
  },
  viewerRegion: "Anatomy viewer",
  organView: {
    clear: "Clear selection",
    empty: "No readings for this organ on the selected day.",
  },
  particlesNote:
    "Illustrative particles. LDL and CRP show the last lab result, not continuous measurements.",
  /** Organ effects from the picked charts (docs/replay-data.md, "Organ effects"). */
  organEffects: {
    region: "Organ effects",
    note: (range: boolean) =>
      `Illustrative organ effects, not a physiological simulation. A lab result shows for ${range ? "three hours" : "an hour"} of replay time after it was taken.`,
    ripple: (time: string, labels: readonly string[]) =>
      `Sampled at ${time}: ${labels.join(", ")}`,
    gauge: (label: string, value: string, position: string, organ: string) =>
      `${label} ${value}, ${position}, shown on the ${organ}`,
    position: {
      below: "below the published range",
      within: "within the published range",
      above: "above the published range",
    },
    sweep: (organ: string, verb: string, label: string) =>
      `The ${organ} ${verb} ${label}`,
    // Sodium and potassium are a whole-body state; the kidneys are shown at work, not as where they are.
    sweepRole: (organ: string, verb: string, label: string) =>
      `The role of the ${organ} in ${verb} ${label}, not where ${label} is: it is held throughout the body`,
    oxygenSweep: (value: string) => `The lungs taking up oxygen (SpO₂ ${value})`,
    waveOut: (label: string, organ: string) => `${label} carried from the ${organ}`,
    waveIn: (label: string, organ: string) => `${label} carried back to the ${organ}`,
    oxygenWave: (value: string) => `Oxygen carried from the heart (SpO₂ ${value})`,
  },
  chartsTitle: "Biomarker charts",
  dataSource: {
    button: (label: string) => `Data source: ${label}`,
    imported: "Imported",
    explanation: {
      measured: "A device reading. In synthetic data, the reading is simulated.",
      derived: "Calculated from other readings or inputs.",
      synthetic: "Generated by a program, not recorded from a person.",
      entered: "Entered by a person.",
      imported:
        "Imported from a file; the original measurement method is not recorded here.",
    },
  },
  picker: {
    group: "Replay date picker",
    dialog: "Choose replay date",
    current: "Replay date: ",
    currentRange: "Replay range: ",
    empty: "Choose date",
    selected: "Selected date",
    today: "Today",
    previousDay: "Previous day",
    nextDay: "Next day",
    mode: "Show",
    dayMode: "Day",
    rangeMode: "Range",
    presets: "Quick ranges",
    lastDays: (count: number) =>
      count === 365
        ? "Last year"
        : count % 30 === 0 && count >= 90
          ? `Last ${String(count / 30)} months`
          : `Last ${String(count)} days`,
    rangeHint: "Pick the first day, then the last.",
    pickLast: "Now pick the last day.",
    rangeTitle: (first: string, last: string) => `${first} to ${last}`,
    dayCount: (count: number) => `${count} ${count === 1 ? "day" : "days"}`,
    tooLong: (max: number) => `Choose up to ${max} days.`,
    apply: "Apply",
    cancel: "Cancel",
  },
  range: {
    invalid: "That date or range could not be read, so one day is shown instead.",
    tooLong: (max: number) =>
      `Ranges can be up to ${max} days, so one day is shown instead.`,
    personalTitle: (count: number) => `${count} days`,
    days: "Days",
    daysNote: "A day counts when any measure has a reading that day.",
    measuredDays: (measured: number, total: number) =>
      `${measured} of ${total} days have readings.`,
    calendarHint:
      "Arrow keys move between days, Up and Down a week; Enter focuses one. Change the range with the date picker.",
    barHint:
      "Select a bar, or press Enter on it, to move the replay to that day's reading, or to the day's start when it has no single reading; a week's bar moves it to the week's first day.",
    noMetrics: "No imported or synced readings in this range.",
    failed: "Could not load this range's readings. The focused day is still shown.",
    truncated: (day: string) =>
      `Imported readings were read up to ${day}; this range holds more than one view reads at once.`,
    connectorWindow:
      "Synced wearables are read from their latest sync, so earlier days may show no data.",
    aggregation: {
      sum: "Daily total",
      mean: "Daily average",
      last: "Daily value",
    },
    dayValue: (label: string, value: string, unit: string, day: string) =>
      `${label} was ${value} ${unit} on ${day}.`.replace(/ {2}/g, " "),
    noDayValue: (label: string, day: string) => `No ${label} reading on ${day}.`,
    readoutNoData: "no data",
  },
  chart: {
    /** Sensor (CGM) and blood readings are different measures, so each says which. */
    glucose: "Sensor glucose",
    bloodGlucose: "Blood glucose",
    steps: "Steps",
    restingHeartRate: "Resting heart rate",
    hrv: "Heart rate variability",
    noData: "No data",
    noDataLower: "no data",
    noReadings: "No readings for this day.",
    empty: "Add charts to see biomarker readings here.",
    syntheticDemo: "Synthetic data",
    dailyRange: "Daily range",
    nightlySummary: "Nightly summary",
    dailySummary: "Daily summary",
    lastObservation: "Last recorded at",
    /** A day with one reading: the pair's labels and its sentence. */
    singleAt: (time: string) => `At ${time}`,
    previous: "Previous",
    previousOn: (day: string) => `Previous · ${day}`,
    kitSingle: (
      label: string,
      value: string,
      unit: string,
      time: string,
      previous: Readonly<{
        value: string;
        day: string;
        gap: string;
        above: boolean;
        same: boolean;
      }> | null,
    ) =>
      `${label} was ${value} ${unit} at ${time}, the day's one reading${
        previous === null
          ? "."
          : previous.same
            ? `, the same as the previous result on ${previous.day}.`
            : `, ${previous.gap} ${unit} ${previous.above ? "above" : "below"} the previous result (${previous.value} ${unit} on ${previous.day}).`
      }`.replace(/ {2}/g, " "),
    cursor: "replay cursor",
    remove: (label: string) => `Remove ${label} chart`,
    sleepPeriod: "Sleep period",
    focus: (label: string) => `Show anatomy for ${label}`,
    resetFocus: "Return to full-body view",
    stale: "Stale · last reading",
    kitNow: (label: string, value: string, unit: string) =>
      `${label} is ${value} ${unit} now.`,
    kitNowRange: (
      label: string,
      value: string,
      unit: string,
      low: string,
      high: string,
    ) => `${label} is ${value} ${unit} now; today it ranges from ${low} to ${high}.`,
    kitLast: (label: string, at: string) =>
      `No ${label} reading now; the last was at ${at}.`,
    kitNoneYet: (label: string) => `No ${label} reading yet at this time.`,
    kitNone: (label: string) => `No ${label} recorded today.`,
    notYet: "No reading yet",
    band: "Derived reference band:",
    gaps: (count: number) => `${count} data ${count === 1 ? "gap" : "gaps"}`,
    to: "to",
    endOfDay: "end of day",
  },
  /** Picker details for each replay chart: category chip, source and one line on what it shows. */
  chartInfo: {
    heart_rate: {
      category: "Heart",
      provider: "Wearable import",
      description: "Beats per minute throughout the day.",
    },
    glucose: {
      category: "Glucose",
      provider: "Continuous glucose monitor",
      description: "Glucose readings from a continuous sensor.",
    },
    blood_glucose: {
      category: "Glucose",
      provider: "Blood glucose measurements",
      description: "Individual readings of glucose in blood.",
    },
    steps: {
      category: "Activity",
      provider: "Wearable import",
      description: "Step counts recorded throughout the day.",
    },
    resting_heart_rate: {
      category: "Heart",
      provider: "Wearable import",
      description: "The resting heart rate reported for the night.",
    },
    hrv_rmssd: {
      category: "Heart",
      provider: "Wearable import",
      description: "Nightly variation in the time between heartbeats, reported as RMSSD.",
    },
  },
  chartPicker: {
    open: "Add biomarkers",
    title: "Add biomarkers",
    selectedBadge: (count: number) => `${count} selected`,
    close: "Close biomarker picker",
    intro: "Choose the charts to personalise your daily replay.",
    search: "Search biomarkers",
    category: "Biomarker category",
    allCategories: "All biomarkers",
    noMatches: "No biomarkers match your search.",
    unit: "Unit:",
    provider: "Provider:",
    noSeries: "This biomarker has no time series in Your Day replay.",
    noRangeReadings: "This chart has no readings in this range.",
    sameRangeMeasure: (label: string) =>
      `In a range, this measure is shown once, as ${label}. Add that chart instead.`,
    whyUnavailable: (label: string) => `Why is ${label} unavailable?`,
    availability: (label: string) => `${label} availability`,
    pages: "Biomarker results pages",
    firstPage: "Go to first page",
    previousPage: "Go to previous page",
    nextPage: "Go to next page",
    lastPage: "Go to last page",
    page: (number: number) => `Page ${number}`,
    showing: (first: number, last: number, total: number) =>
      `Showing ${first}–${last} of ${total} ${total === 1 ? "biomarker" : "biomarkers"}`,
    selected: (count: number) => `${count} ${count === 1 ? "chart" : "charts"} selected`,
    cancel: "Cancel",
    apply: "Apply selection",
    labProvider: "Lab result (Anchor catalogue)",
    wearableProvider: "Wearable measurement catalogue",
    wearableMeasure: "Wearable measurement.",
    replaySeries: "Time series in Day Replay.",
    sensorGlucose: "Glucose readings from a continuous sensor.",
    sleepIntervals: "Sleep intervals in Day Replay.",
    sleepStages: "Last night's sleep stages and sleep score.",
    activityLevels:
      "Timed activity levels in Day Replay. Select an interval to jump to it.",
    sleepOnTimeline: "Sleep is shown on the replay timeline, not as a chart.",
    panels: {
      title: "Saved panels",
      none: "No saved panels yet. Pick one to six charts below and save them under a name.",
      show: (name: string, count: number) =>
        `Show ${name}: ${count} ${count === 1 ? "chart" : "charts"}`,
      count: (count: number) => `${count} ${count === 1 ? "chart" : "charts"}`,
      notOnOffer: "None of these charts can be shown with this data.",
      remove: (name: string) => `Delete saved panel ${name}`,
      nameLabel: "Panel name",
      namePlaceholder: "Name this selection",
      save: "Save as panel",
      saved: (name: string) => `Saved panel ${name}.`,
      replaces: (name: string) => `A panel called ${name} exists; saving replaces it.`,
      problem: {
        name: "Give the panel a name of up to 40 characters.",
        empty: "Pick at least one chart to save a panel.",
        tooMany: "A panel holds up to six charts.",
        unsupported: "A panel can only hold charts that can be shown here.",
      },
    },
  },
  personal: {
    signIn: "Sign in to replay your data.",
    unlock: "Unlock your vault to replay your data.",
    noAccount: "No personal data account was found.",
    invalidQuery: "Choose a valid date to replay your data.",
    loadFailed: "Could not load your replay data. Try another date or reload the page.",
    heading: (zone: string) => `My Data · ${zone}`,
    sources: "Imported observations and the latest synced wearable records.",
    noReadings: "No imported or synced wearable readings for this date.",
    findingZone: "Finding your time zone…",
    importedSource: "Imported record",
    demoLabSource: "Synthetic lab",
    demoWearableSource: "Synthetic wearable",
  },
  viewer: {
    label: "Organ-level 3D reference anatomy",
    keyboardPick: "Press Enter or Space to select the organ at the center of the view.",
    noWebgl: "The reference atlas needs WebGL.",
    contextLost: "The 3D view lost its WebGL context.",
    failed: "The reference atlas could not be loaded.",
    retry: "Try again",
    loading: "Loading reference atlas…",
  },
} as const;

/** A range in Your Day: the chart kit's cards for a stretch of nights, one focused (#866). */
export const YOUR_TEN_DAYS_COPY = {
  range: (first: string, last: string) => `${first} to ${last}`,
  weekOf: (first: string, last: string) => `${first} to ${last}`,
  weeklyAverage: "average",
  rangeMedian: "Median",
  weeklyMedian: "Weekly median",
  stepsTotal: (total: string, when: string) => `${total} steps ${when}.`,
  synthetic: "Synthetic data",
  measured: "Measured",
  derived: "Derived",
  syntheticTag: "Synthetic",
  enteredTag: "Entered",
  howWorkedOut: "How is this worked out?",
  noData: "No data",
  usual: "Usual",
  label: {
    stages: "Sleep: Stages",
    score: "Sleep: Score",
    nights: "Nights",
    resting: "Resting heart rate",
    hrv: "HRV",
    heart: "Heart rate",
    steps: "Steps",
    weekly: "Steps: Weekly",
    stepsTrend: "Steps: Daily",
    scoreTrend: "Sleep: Nightly scores",
    restingTrend: "Resting heart rate: Nightly",
    hrvTrend: "HRV: Nightly",
  },
  /** The night that ended on a day: within the last week by its weekday, else by its date. */
  nightByWeekday: (weekday: string) => `on ${weekday} night`,
  nightByDate: (date: string) => `on the night of ${date}`,
  onDay: (day: string) => `on ${day}`,
  lastNightWords: "last night",
  todayWords: "today",
  deepSleep: (time: string, when: string) => `You spent ${time} in deep sleep ${when}.`,
  deepSleepSoFar: (time: string) => `${time} in deep sleep so far.`,
  noSleep: (when: string) => `No sleep was recorded ${when}.`,
  scoreTitle: "Sleep score",
  score: (score: number, when: string) =>
    `Your sleep score was ${score} ${when}, from duration, bedtime and interruptions.`,
  scoreSummary: (score: number, when: string) => `Your sleep score was ${score} ${when}.`,
  noScore: (when: string) => `No sleep score ${when}.`,
  nightly: (name: string, value: string, unit: string, when: string) =>
    `${name} was ${value}${unit ? ` ${unit}` : ""} ${when}`,
  nightlyNoUsual: `; a usual needs ${BASELINE_MIN_NIGHTS} nights on record.`,
  nightlySame: ", the same as your usual.",
  nightlyGap: (gap: number, above: boolean) =>
    `, ${gap} ${above ? "above" : "below"} your usual.`,
  noNightly: (name: string, when: string) => `No ${name} was recorded ${when}.`,
  heartRange: (low: number, high: number, when: string) =>
    `Your heart rate ranged from ${low} to ${high} beats per minute ${when}.`,
  noHeart: (when: string) => `No heart rate was recorded ${when}.`,
  noHeartYet: "No heart rate recorded yet at this time.",
  noStepsYet: "No steps recorded yet at this time.",
  waitingForReplay: "No readings yet at this replay time.",
  replayRange: "Range so far",
  heartRangeSoFar: (low: number, high: number) =>
    `Your heart rate has ranged from ${low} to ${high} beats per minute so far today.`,
  stepsSoFar: (total: string, more: boolean) =>
    `${total} steps so far today, ${more ? "more" : "fewer"} than usual by now.`,
  lastNight: "Last night",
  latest: "Latest",
  steps: (total: string, when: string, more: boolean, wholeDay: boolean) =>
    `${total} steps ${when}, ${more ? "more" : "fewer"} than usual by ${wholeDay ? "the end of the day" : "then"}.`,
  stepsNoUsual: (total: string, when: string) =>
    `${total} steps ${when}; a usual needs ${BASELINE_MIN_NIGHTS} days on record.`,
  noSteps: (when: string) => `No steps were recorded ${when}.`,
  weekly: (average: string, days: number) =>
    `You averaged ${average} steps a day on the ${days} days with steps.`,
  noWeekly: "No steps were recorded in these 7 days.",
  averageSteps: "Average steps",
  measuredNights: (measured: number, total: number) =>
    `${measured} of ${total} nights measured.`,
  calendarHint:
    "Arrow keys move between nights, Up and Down a week; Enter focuses one. Change the range with the date picker.",
  readoutMeasured: "measured",
  readoutNoData: "no data",
  legend: {
    measured: "Measured",
    noData: "No data",
    selected: "Selected",
    notShown: "Not shown",
  },
  note: {
    stages: "Synthetic stages.",
    nightly: `Usual: median of the ${BASELINE_WINDOW_DAYS} days before.`,
    nightlyShort: `Usual: ${BASELINE_WINDOW_DAYS}-day median.`,
    heart: "Lowest to highest, hour by hour.",
    steps: "Grey is your usual by the same hour.",
    weekly: "Each day against the week's average.",
    scoreTrend: "Each night's score; the line is the range's median.",
    nights: "A night counts as measured when it has a resting heart rate or HRV reading.",
    stepsTrend: "Each day's total; the line is the range's median.",
  },
  table: {
    caption: (title: string) => `Each night shown: ${title.toLowerCase()}`,
    date: "Night ending",
    resting: "Resting heart rate",
    hrv: "HRV",
    score: "Sleep score",
    steps: "Steps",
  },
} as const;
