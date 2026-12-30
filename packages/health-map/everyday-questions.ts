/**
 * Everyday questions about the synthetic person, to test whether Open the map
 * finds the right dots from plain wording. Written and committed before the
 * matching was changed. `heldOut` questions are not looked at while tuning:
 * they are scored once, at the end, for the old and the new matching.
 *
 * `expect` lists the dots that must open as fitting the question (not as
 * context); an empty list means the question is off-topic and nothing should
 * open.
 */

export type EverydayQuestion = Readonly<{
  question: string;
  expect: readonly string[];
  heldOut: boolean;
}>;

export const EVERYDAY_QUESTIONS: readonly EverydayQuestion[] = [
  // Tuning
  { question: "Why was my recovery low this week?", expect: ["hrv"], heldOut: false },
  {
    question: "Did I sleep less after training late?",
    expect: ["late-training", "sleep-length"],
    heldOut: false,
  },
  { question: "How many hours do I sleep?", expect: ["sleep-length"], heldOut: false },
  {
    question: "Is my pulse at rest going down?",
    expect: ["resting-heart-rate"],
    heldOut: false,
  },
  { question: "Am I walking enough?", expect: ["daily-steps"], heldOut: false },
  { question: "What was my fasting sugar?", expect: ["morning-glucose"], heldOut: false },
  { question: "How are my kidneys doing?", expect: ["kidneys"], heldOut: false },
  {
    question: "What does my cholesterol mean for my heart?",
    expect: ["ldl-cholesterol", "heart"],
    heldOut: false,
  },
  {
    question: "Is my blood pressure a problem?",
    expect: ["blood-pressure"],
    heldOut: false,
  },
  {
    question: "What did the CT show about my liver?",
    expect: ["liver", "scan-march"],
    heldOut: false,
  },
  {
    question: "Did exams affect my sleep?",
    expect: ["exam-week", "sleep-length"],
    heldOut: false,
  },
  {
    question: "Why am I so tired in the mornings?",
    expect: ["sleep-length"],
    heldOut: false,
  },
  { question: "Is my heart healthy?", expect: ["heart"], heldOut: false },
  {
    question: "What is my kidney function blood test?",
    expect: ["creatinine"],
    heldOut: false,
  },
  {
    question: "Does working out in the evening hurt my HRV?",
    expect: ["late-training", "hrv"],
    heldOut: false,
  },
  { question: "How stressed is my body this week?", expect: ["hrv"], heldOut: false },
  {
    question: "Should I worry about my bad cholesterol?",
    expect: ["ldl-cholesterol"],
    heldOut: false,
  },
  { question: "What's the weather tomorrow?", expect: [], heldOut: false },
  { question: "Can you recommend a pasta recipe?", expect: [], heldOut: false },
  {
    question: "How do my steps relate to my heart rate?",
    expect: ["daily-steps", "resting-heart-rate"],
    heldOut: false,
  },
  // Held out
  {
    question: "Was my recovery worse during exam week?",
    expect: ["hrv", "exam-week"],
    heldOut: true,
  },
  { question: "How well am I sleeping lately?", expect: ["sleep-length"], heldOut: true },
  {
    question: "What's my blood sugar like when I wake up?",
    expect: ["morning-glucose"],
    heldOut: true,
  },
  {
    question: "Is my resting pulse higher than usual?",
    expect: ["resting-heart-rate"],
    heldOut: true,
  },
  { question: "What do my kidney numbers say?", expect: ["kidneys"], heldOut: true },
  {
    question: "How big is my liver on the scan?",
    expect: ["liver", "scan-march"],
    heldOut: true,
  },
  {
    question: "Does late exercise change how I sleep?",
    expect: ["late-training", "sleep-length"],
    heldOut: true,
  },
  {
    question: "Is high blood pressure bad for my heart?",
    expect: ["blood-pressure", "heart"],
    heldOut: true,
  },
  { question: "Who won the football last night?", expect: [], heldOut: true },
  { question: 'Translate "good morning" into French.', expect: [], heldOut: true },
];
