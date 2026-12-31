import { describe, expect, spyOn, test } from "bun:test";

import { scansOffFor, scansOffHere, type ScansSwitchPorts } from "./scans-switch";

const ports = (
  allowed: boolean,
  over: Partial<ScansSwitchPorts> = {},
  asked: (string | null)[] = [],
): ScansSwitchPorts => ({
  actorId: async () => "actor",
  userIdOf: async (actorId) => `user of ${actorId}`,
  allowed: async (userId) => {
    asked.push(userId);
    return allowed;
  },
  ...over,
});

describe("the CT scans switch", () => {
  test("is asked for the person of the request", async () => {
    const asked: (string | null)[] = [];
    expect(await scansOffHere(ports(false, {}, asked))).toBe(true);
    expect(await scansOffHere(ports(true, {}, asked))).toBe(false);
    expect(asked).toEqual(["user of actor", "user of actor"]);
  });

  test("a signed-out visitor gets the default, and is not looked up", async () => {
    const asked: (string | null)[] = [];
    const visitor = ports(
      true,
      {
        actorId: async () => null,
        userIdOf: async () => {
          throw new Error("looked up");
        },
      },
      asked,
    );
    expect(await scansOffHere(visitor)).toBe(false);
    expect(asked).toEqual([null]);
    expect(await scansOffFor(null, visitor)).toBe(false);
  });

  test("counts as off when the person cannot be looked up, and logs no detail", async () => {
    const log = spyOn(console, "error").mockImplementation(() => undefined);
    const broken = ports(true, {
      userIdOf: async () => {
        throw new TypeError("a detail that stays out of the log");
      },
    });
    expect(await scansOffHere(broken)).toBe(true);
    expect(log.mock.calls).toEqual([
      ["[scans] could not read the CT scans switch", "TypeError"],
    ]);
    log.mockRestore();
  });
});
