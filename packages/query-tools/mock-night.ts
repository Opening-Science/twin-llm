import MOCK_NIGHT from "./fixtures/mock-night.json";

/**
 * The night before the illustrative mock day (`fixtures/mock-night.json`):
 * made-up sleep stages and a made-up score for the same synthetic person,
 * so the kiosk's sleep beats have a night to draw. It sits beside the
 * kiosk-day contract (`docs/kiosk-day.md`), not in it: open-twin-xr reads
 * the day unchanged. Spans are minutes from bedtime.
 */

export const MOCK_NIGHT_STAGES = ["awake", "rem", "core", "deep"] as const;

export type MockNight = Readonly<{
  bedtime: string;
  wake: string;
  spans: readonly Readonly<{
    stage: (typeof MOCK_NIGHT_STAGES)[number];
    start: number;
    end: number;
  }>[];
  score: Readonly<{
    band: string;
    parts: readonly Readonly<{ label: string; value: number; max: number }>[];
  }>;
}>;

const isStage = (stage: string): stage is MockNight["spans"][number]["stage"] =>
  (MOCK_NIGHT_STAGES as readonly string[]).includes(stage);

export const mockNight = (): MockNight => ({
  bedtime: MOCK_NIGHT.bedtime,
  wake: MOCK_NIGHT.wake,
  spans: MOCK_NIGHT.spans.flatMap(({ stage, start, end }) =>
    isStage(stage) ? [{ stage, start, end }] : [],
  ),
  score: MOCK_NIGHT.score,
});
