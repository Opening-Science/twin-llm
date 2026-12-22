import { describe, expect, test } from "bun:test";

import { createActivityHub } from "@/infrastructure/activity/activity-hub";
import { type Activity, LABEL } from "@/infrastructure/activity/activity-model";

import { activityStream } from "./activity-stream";

const job = (id: string): Activity => ({
  id,
  kind: "generator",
  state: "running",
  label: LABEL.generator,
  startedAt: 1,
  endedAt: null,
  href: "/synthea",
  pausable: false,
  notify: true,
  run: null,
  pid: null,
  progress: null,
});

/** Opens a stream and returns a reader of its text so far. */
const open = (over: Partial<Parameters<typeof activityStream>[0]> = {}) => {
  const hub = createActivityHub({ now: () => 10 });
  const beats: Array<() => void> = [];
  const state = { unlocked: true };
  const response = activityStream({
    hub,
    actorId: "ana",
    unlocked: () => state.unlocked,
    every: (fn) => {
      beats.push(fn);
      return () => {};
    },
    ...over,
  });
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const text = { all: "" };
  const read = async (): Promise<string> => {
    const chunk = await reader.read();
    if (!chunk.done) text.all += decoder.decode(chunk.value);
    return text.all;
  };
  return { hub, response, beats, state, read, reader };
};

describe("activityStream", () => {
  test("is an event stream that starts with a retry and the viewer's snapshot", async () => {
    const hub = createActivityHub({ now: () => 10 });
    hub.publish("ana", job("mine"));
    hub.publish("ben", job("theirs"));
    const { response, read } = open({ hub });
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    await read();
    const text = await read();
    expect(text).toStartWith("retry: 30000\n\n");
    expect(text).toContain('event: snapshot\ndata: {"jobs":[{"id":"mine"');
    expect(text).not.toContain("theirs");
  });

  test("sends the viewer's changes and the ownerless ones, not another person's", async () => {
    const { hub, read } = open();
    await read();
    await read();
    hub.publish("ben", job("theirs"));
    hub.publish(null, job("lab"));
    const text = await read();
    expect(text).toContain('event: job\ndata: {"id":"lab"');
    expect(text).not.toContain("theirs");
  });

  test("a locked vault says locked and ends, at the start or later", async () => {
    const locked = open({ unlocked: () => false });
    await locked.read();
    expect(await locked.read()).toContain("event: locked");
    expect((await locked.reader.read()).done).toBe(true);

    const later = open();
    await later.read();
    await later.read();
    later.state.unlocked = false;
    later.beats[0]!();
    expect(await later.read()).toContain("event: locked");
    expect((await later.reader.read()).done).toBe(true);
  });
});
