import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The idle-lock forget must not depend on the sidebar (#1019): the lock
 * button is only mounted while the sidebar is pinned or peeking or the phone
 * menu is open, so the shell mounts the forgetter outside the frame. The
 * shell layout reads the database, so this checks its source, as the
 * kiosk's storage test does.
 */
const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const LAYOUT = read("../../app/(shell)/layout.tsx");
const LOCK_BUTTON = read("./lock-button.tsx");

describe("the shell forgets on an idle lock whatever the sidebar does", () => {
  test("mounts the forgetter on personal pages with the vault state", () => {
    expect(LAYOUT).toContain(
      "{vault.personal && <ForgetWhenLocked unlocked={vault.unlocked} />}",
    );
  });

  test("outside the frame, so a tucked sidebar cannot unmount it", () => {
    const forgetter = LAYOUT.indexOf("<ForgetWhenLocked");
    expect(forgetter).toBeGreaterThan(LAYOUT.indexOf("</AppFrame>"));
    expect(LAYOUT.indexOf("sidebar={{")).toBeLessThan(LAYOUT.indexOf("</AppFrame>"));
  });

  test("the sidebar's lock button no longer carries it", () => {
    expect(LOCK_BUTTON).not.toContain("forgetWhenLocked");
  });
});
