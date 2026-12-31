import { describe, expect, test } from "bun:test";

import {
  usageStatisticsAllowed,
  type UsageStatisticsPorts,
  viewerAllowsUsageStatistics,
} from "./usage-statistics";

const ports = (
  overrides: Partial<UsageStatisticsPorts> = {},
): UsageStatisticsPorts & { asked: (string | null)[]; errors: string[] } => {
  const asked: (string | null)[] = [];
  const errors: string[] = [];
  return {
    asked,
    errors,
    findUserId: async (clerkId) => `app-${clerkId}`,
    allowed: async (userId) => {
      asked.push(userId);
      return true;
    },
    logError: (message, name) => errors.push(`${message} ${name}`),
    ...overrides,
  };
};

const NOT_READ =
  "[analytics] could not read the usage statistics switch; nothing is sent TypeError";
const fails = async (): Promise<never> => {
  throw new TypeError("connection to 10.0.0.7 refused");
};

describe("usageStatisticsAllowed", () => {
  test("asks for the person's own row and passes the answer on", async () => {
    const on = ports();
    expect(await usageStatisticsAllowed("u1", on)).toBe(true);
    expect(on.asked).toEqual(["app-u1"]);
    expect(
      await usageStatisticsAllowed("u1", ports({ allowed: async () => false })),
    ).toBe(false);
  });

  test("a visitor is asked about as nobody, without looking for a row", async () => {
    const given = ports({ findUserId: fails });
    expect(await usageStatisticsAllowed(null, given)).toBe(true);
    expect(given.asked).toEqual([null]);
  });

  test("a failed read is off and logs the error's name only", async () => {
    const noRow = ports({ findUserId: fails });
    expect(await usageStatisticsAllowed("u1", noRow)).toBe(false);
    expect(noRow.asked).toEqual([]);
    expect(noRow.errors).toEqual([NOT_READ]);

    const noAnswer = ports({ allowed: fails });
    expect(await usageStatisticsAllowed("u1", noAnswer)).toBe(false);
    expect(noAnswer.errors).toEqual([NOT_READ]);
  });
});

describe("viewerAllowsUsageStatistics", () => {
  test("asks for whoever is signed in", async () => {
    const given = ports();
    expect(await viewerAllowsUsageStatistics(async () => "u2", given)).toBe(true);
    expect(given.asked).toEqual(["app-u2"]);
  });

  test("a sign-in that cannot be read is off", async () => {
    const given = ports();
    expect(await viewerAllowsUsageStatistics(fails, given)).toBe(false);
    expect(given.asked).toEqual([]);
    expect(given.errors).toEqual([NOT_READ]);
  });
});
