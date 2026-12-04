export type OuraSleepStage = "awake" | "rem" | "core" | "deep";

type StageBlock = Readonly<{ stage: OuraSleepStage; startMs: number; endMs: number }>;

const OURA_PHASE: Readonly<Record<string, OuraSleepStage>> = {
  "1": "deep",
  "2": "core",
  "3": "rem",
  "4": "awake",
};
const OURA_PHASE_MS = 5 * 60_000;

/** Each character covers five minutes from bedtime; unknown codes leave gaps. */
export const ouraStages = (phases: string, startMs: number): readonly StageBlock[] =>
  [...phases].reduce<StageBlock[]>((blocks, char, i) => {
    const stage = OURA_PHASE[char];
    if (!stage) return blocks;
    const startAt = startMs + i * OURA_PHASE_MS;
    const last = blocks.at(-1);
    if (last && last.stage === stage && last.endMs === startAt) {
      return [...blocks.slice(0, -1), { ...last, endMs: startAt + OURA_PHASE_MS }];
    }
    return [...blocks, { stage, startMs: startAt, endMs: startAt + OURA_PHASE_MS }];
  }, []);
