import { describe, expect, test } from "bun:test";

import { type Activity, LABEL } from "@/infrastructure/activity/activity-model";

import { shouldNotify } from "./activity-notify";

const done: Activity = {
  id: "a",
  kind: "evaluation",
  state: "done",
  label: LABEL.evaluation,
  startedAt: 1,
  endedAt: 2,
  href: "/lab/evaluations",
  pausable: true,
  notify: true,
  run: null,
  pid: null,
  progress: null,
};
const page = { choice: "on", hidden: true, support: "granted" } as const;

describe("shouldNotify", () => {
  test("only a finish, switched on, granted, while the tab is hidden", () => {
    expect(shouldNotify(done, page)).toBe(true);
    expect(shouldNotify({ ...done, state: "failed" }, page)).toBe(true);
    expect(shouldNotify({ ...done, state: "running", endedAt: null }, page)).toBe(false);
    expect(shouldNotify(done, { ...page, choice: "off" })).toBe(false);
    expect(shouldNotify(done, { ...page, hidden: false })).toBe(false);
    expect(shouldNotify(done, { ...page, support: "ask" })).toBe(false);
    expect(shouldNotify(done, { ...page, support: "blocked" })).toBe(false);
  });

  test("a task whose bell is off never notifies", () => {
    expect(shouldNotify({ ...done, kind: "task", notify: false }, page)).toBe(false);
  });
});
