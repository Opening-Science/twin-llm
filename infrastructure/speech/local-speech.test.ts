import { afterEach, describe, expect, test } from "bun:test";

import { localSpeechSound, playSound, readPieces } from "./local-speech";

/** Reading aloud with the service's voice, against stand-ins: no browser and no sound. */

const realFetch = globalThis.fetch;
const realAudio = globalThis.Audio;
afterEach(() => {
  globalThis.fetch = realFetch;
  globalThis.Audio = realAudio;
});

const fetchWith = (answer: (init: RequestInit) => Promise<Response>) => {
  globalThis.fetch = ((_url: string, init: RequestInit) =>
    answer(init)) as unknown as typeof fetch;
};
const live = () => new AbortController().signal;

describe("localSpeechSound", () => {
  test("sends the piece and its language, and gives the sound back", async () => {
    const sent: unknown[] = [];
    fetchWith((init) => {
      sent.push(JSON.parse(String(init.body)));
      return Promise.resolve(new Response("wav"));
    });
    const sound = await localSpeechSound("Guten Tag.", "de", live());
    expect(await sound?.text()).toBe("wav");
    expect(sent).toEqual([{ text: "Guten Tag.", language: "de" }]);
  });

  test("a refusal, a lost connection and a piece given up on are all no sound", async () => {
    fetchWith(() => Promise.resolve(new Response("", { status: 502 })));
    expect(await localSpeechSound("Hi.", "en", live())).toBeNull();
    fetchWith(() => Promise.reject(new TypeError("down")));
    expect(await localSpeechSound("Hi.", "en", live())).toBeNull();
    fetchWith(
      ({ signal }) =>
        new Promise((_, reject) =>
          signal?.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    );
    expect(await localSpeechSound("Hi.", "en", AbortSignal.timeout(5))).toBeNull();
  });
});

const PIECES = ["One.", "Two.", "Three."];

/** Reads PIECES; `silent` has no sound, `unplayable` a sound that will not play. */
const reading = ({ silent = "", unplayable = "", stopAt = "" } = {}) => {
  const log: string[] = [];
  const controller = new AbortController();
  const unread = readPieces({
    pieces: PIECES,
    sound: (piece) => {
      log.push(`ask ${piece}`);
      return Promise.resolve(piece === silent ? null : new Blob([piece]));
    },
    play: async (sound, onStart) => {
      const piece = await sound.text();
      if (piece === unplayable) throw new Error("not allowed");
      onStart();
      log.push(`play ${piece}`);
      if (piece === stopAt) controller.abort();
    },
    signal: controller.signal,
    onFirstWords: () => log.push("first words"),
  });
  return { unread, log };
};

describe("readPieces", () => {
  test("reads in order, asks for the next while one plays, marks the first words once", async () => {
    const { unread, log } = reading();
    expect(await unread).toEqual([]);
    expect(log).toEqual([
      "ask One.",
      "ask Two.",
      "first words",
      "play One.",
      "ask Three.",
      "play Two.",
      "play Three.",
    ]);
  });

  test("no sound at the start leaves the whole answer to the browser", async () => {
    const { unread, log } = reading({ silent: "One." });
    expect(await unread).toEqual(PIECES);
    expect(log).toEqual(["ask One."]);
  });

  test("a failure partway leaves the rest, and nothing is read twice", async () => {
    expect(await reading({ silent: "Two." }).unread).toEqual(["Two.", "Three."]);
    expect(await reading({ unplayable: "Two." }).unread).toEqual(["Two.", "Three."]);
  });

  test("a stopped answer leaves nothing to read on", async () => {
    const { unread, log } = reading({ stopAt: "One." });
    expect(await unread).toEqual([]);
    expect(log).not.toContain("play Two.");
  });
});

/** Two pieces; the second takes `makeMs`, the first plays for `playMs`, the listener waits 60 ms. */
const slowSecond = (makeMs: number, playMs: number) => {
  const played: string[] = [];
  const unread = readPieces({
    pieces: ["One.", "Two."],
    sound: (piece, signal) =>
      new Promise((resolve) => {
        signal.addEventListener("abort", () => resolve(null));
        setTimeout(() => resolve(new Blob([piece])), piece === "Two." ? makeMs : 0);
      }),
    play: async (sound) => {
      played.push(await sound.text());
      await Bun.sleep(playMs);
    },
    signal: live(),
    onFirstWords: () => undefined,
    waitMs: 60,
  });
  return { unread, played };
};

describe("waiting for the next piece", () => {
  test("time spent while the piece before it plays does not count", async () => {
    const { unread, played } = slowSecond(150, 150);
    expect(await unread).toEqual([]);
    expect(played).toEqual(["One.", "Two."]);
  });

  test("too long a silence gives it to the browser and asks no more", async () => {
    const { unread, played } = slowSecond(2000, 10);
    expect(await unread).toEqual(["Two."]);
    expect(played).toEqual(["One."]);
  });
});

/** An `Audio` that only plays, ends or fails when the test says so. */
class StubAudio extends EventTarget {
  static last: StubAudio;
  static refuses = false;
  paused = false;
  constructor() {
    super();
    StubAudio.last = this;
  }
  play() {
    return StubAudio.refuses
      ? Promise.reject(new Error("not allowed"))
      : Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
}

const playing = (signal: AbortSignal, refuses = false) => {
  StubAudio.refuses = refuses;
  globalThis.Audio = StubAudio as unknown as typeof Audio;
  const marks: string[] = [];
  const done = playSound(new Blob(["wav"]), signal, () => marks.push("start"));
  return { done, marks, audio: StubAudio.last };
};

describe("playSound", () => {
  test("starts when it is heard and settles at its end", async () => {
    const { done, marks, audio } = playing(live());
    expect(marks).toEqual([]);
    audio.dispatchEvent(new Event("playing"));
    audio.dispatchEvent(new Event("ended"));
    await done;
    expect(marks).toEqual(["start"]);
  });

  test("stopping pauses it and is not a failure", async () => {
    const controller = new AbortController();
    const { done, audio } = playing(controller.signal);
    controller.abort();
    await done;
    expect(audio.paused).toBe(true);
  });

  test("a sound that breaks or may not play rejects", async () => {
    const broken = playing(live());
    broken.audio.dispatchEvent(new Event("error"));
    await expect(broken.done).rejects.toThrow("could not be played");
    await expect(playing(live(), true).done).rejects.toThrow("not allowed");
  });
});
