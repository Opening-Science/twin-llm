import { describe, expect, test } from "bun:test";

import { createActivityHub, visibleTo } from "./activity-hub";
import { type Activity, LABEL } from "./activity-model";

const job = (id: string): Activity => ({
  id,
  kind: "generator",
  state: "running",
  label: LABEL.generator,
  startedAt: 1,
  endedAt: null,
  href: null,
  pausable: false,
  notify: true,
  run: null,
  pid: null,
  progress: null,
});

describe("createActivityHub", () => {
  test("a viewer sees their own jobs and the ownerless ones, never another person's", () => {
    const hub = createActivityHub({ now: () => 10 });
    hub.publish("ana", job("mine"));
    hub.publish("ben", job("theirs"));
    hub.publish(null, job("lab"));
    expect(
      hub
        .listFor("ana")
        .map((one) => one.id)
        .sort(),
    ).toEqual(["lab", "mine"]);
    expect(visibleTo("ben", "ana")).toBe(false);
    expect(visibleTo(null, "ana")).toBe(true);
  });

  test("listeners hear every change, and a broken one does not stop the rest", () => {
    const hub = createActivityHub({ now: () => 10 });
    const heard: string[] = [];
    hub.subscribe(() => {
      throw new Error("broken");
    });
    hub.subscribe((owner, activity) => heard.push(`${owner}:${activity.id}`));
    hub.publish("ana", job("a"));
    expect(heard).toEqual(["ana:a"]);
  });

  test("watchers run only while someone listens, and each is added once", () => {
    const hub = createActivityHub({ now: () => 10 });
    const log: string[] = [];
    const start = () => {
      log.push("start");
      return () => log.push("stop");
    };
    hub.addWatcher("lab", start);
    hub.addWatcher("lab", start);
    expect(log).toEqual([]);
    const first = hub.subscribe(() => {});
    const second = hub.subscribe(() => {});
    expect(log).toEqual(["start"]);
    first();
    expect(log).toEqual(["start"]);
    second();
    expect(log).toEqual(["start", "stop"]);
  });
});
