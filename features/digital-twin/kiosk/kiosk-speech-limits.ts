/** The longest clip the kiosk's speech route takes: 8 seconds of 16 kHz mono. */
export const KIOSK_CLIP_SECONDS = 8;
export const KIOSK_CLIPS_PER_MINUTE = 12;
export const KIOSK_ANSWERS_PER_MINUTE = 30;

/**
 * A limit per rolling minute, for the whole machine: `take` says whether one
 * more is allowed now and counts it if so. In memory, so a restart clears it;
 * the kiosk is one machine and one server.
 */
export type MinuteLimit = Readonly<{ take: () => boolean }>;

const MINUTE_MS = 60_000;

export const createMinuteLimit = (
  perMinute: number,
  now: () => number = () => Date.now(),
): MinuteLimit => {
  // The times of the requests counted in the last minute, oldest first.
  const times: number[] = [];
  return {
    take: () => {
      const at = now();
      while (times.length > 0 && at - (times[0] ?? at) >= MINUTE_MS) times.shift();
      if (times.length >= perMinute) return false;
      times.push(at);
      return true;
    },
  };
};
