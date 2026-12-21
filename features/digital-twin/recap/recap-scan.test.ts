import { describe, expect, test } from "bun:test";

import { PersonalDataLockedError } from "@/infrastructure/field-cipher-runtime";

import { pickRecapSnapshot, recapScanUrl, type RecapScanPorts } from "./recap-scan";

const SNAPSHOTS = [
  { id: "snap-new-no-mesh", viatarId: 30, hasAvatar: false },
  { id: "snap-new", viatarId: 20, hasAvatar: true },
  { id: "snap-old", viatarId: 10, hasAvatar: true },
];

describe("pickRecapSnapshot: the person's own scan for Twin Recap", () => {
  test("the pinned scan when it has a mesh", () => {
    expect(pickRecapSnapshot(SNAPSHOTS, 10)).toBe("snap-old");
  });

  test("else the newest snapshot with a mesh", () => {
    expect(pickRecapSnapshot(SNAPSHOTS, null)).toBe("snap-new");
    expect(pickRecapSnapshot(SNAPSHOTS, 30)).toBe("snap-new");
    expect(pickRecapSnapshot(SNAPSHOTS, 99)).toBe("snap-new");
  });

  test("no snapshot with a mesh: none, so the demo body shows", () => {
    expect(pickRecapSnapshot([SNAPSHOTS[0]!], 30)).toBeNull();
    expect(pickRecapSnapshot([], null)).toBeNull();
  });
});

describe("recapScanUrl", () => {
  const ports = (
    subject: { id: string; defaultViatarId: number | null } | null,
  ): RecapScanPorts & { asked: unknown[] } => {
    const asked: unknown[] = [];
    return {
      asked,
      findSubject: async (userId, subjectId) => {
        asked.push(["subject", userId, subjectId]);
        return subject;
      },
      listSnapshots: async (userId, subjectId, actor) => {
        asked.push(["snapshots", userId, subjectId, actor]);
        return SNAPSHOTS;
      },
    };
  };

  test("Self by default: the avatar route of the picked snapshot", async () => {
    const fake = ports({ id: "subj-self", defaultViatarId: 10 });
    expect(await recapScanUrl({ userId: "u1", actor: "a1" }, fake)).toBe(
      "/api/vitronic/avatar/snap-old",
    );
    expect(fake.asked).toEqual([
      ["subject", "u1", null],
      ["snapshots", "u1", "subj-self", "a1"],
    ]);
  });

  test("a named subject is looked up for this user only", async () => {
    const fake = ports({ id: "subj-r", defaultViatarId: null });
    expect(
      await recapScanUrl({ userId: "u1", actor: "a1", subjectId: "subj-r" }, fake),
    ).toBe("/api/vitronic/avatar/snap-new");
    expect(fake.asked[0]).toEqual(["subject", "u1", "subj-r"]);
  });

  test("no subject: null, and no snapshot read", async () => {
    const fake = ports(null);
    expect(await recapScanUrl({ userId: "u1", actor: "a1" }, fake)).toBeNull();
    expect(fake.asked).toHaveLength(1);
  });

  test("a locked vault: null, so the demo body shows", async () => {
    const fake = {
      ...ports({ id: "subj-self", defaultViatarId: 10 }),
      listSnapshots: async () => {
        throw new PersonalDataLockedError();
      },
    };
    expect(await recapScanUrl({ userId: "u1", actor: "a1" }, fake)).toBeNull();
  });

  test("any other failure is not hidden", async () => {
    const fake = {
      ...ports({ id: "subj-self", defaultViatarId: 10 }),
      listSnapshots: async () => {
        throw new Error("database down");
      },
    };
    expect(recapScanUrl({ userId: "u1", actor: "a1" }, fake)).rejects.toThrow(
      "database down",
    );
  });
});
