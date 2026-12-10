import { describe, expect, test } from "bun:test";

import {
  forgetPersonalMemory,
  YOUR_DAY_CHARTS_PREFIX,
  type ForgettableStorage,
} from "./personal-browser-memory";

const storageWith = (entries: Record<string, string>) => {
  const data = new Map(Object.entries(entries));
  const storage: ForgettableStorage = {
    get length() {
      return data.size;
    },
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
  };
  return { data, storage };
};

describe("forgetting personal browser memory", () => {
  test("removes every saved Your Day choice and nothing else", () => {
    const { data, storage } = storageWith({
      [`${YOUR_DAY_CHARTS_PREFIX}aaa`]: '["steps"]',
      [`${YOUR_DAY_CHARTS_PREFIX}bbb`]: '["sleep"]',
      "twinllm.panel.sidebar": "open",
      theme: "dark",
    });
    expect(forgetPersonalMemory(storage)).toBe(2);
    expect([...data.keys()].sort()).toEqual(["theme", "twinllm.panel.sidebar"]);
  });

  test("missing or throwing storage never fails the lock or Unlink", () => {
    expect(forgetPersonalMemory(null)).toBe(0);
    const throwing: ForgettableStorage = {
      get length(): number {
        throw new Error("blocked");
      },
      key: () => null,
      removeItem: () => undefined,
    };
    expect(forgetPersonalMemory(throwing)).toBe(0);
  });
});
