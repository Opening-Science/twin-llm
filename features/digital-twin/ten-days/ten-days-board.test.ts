import { describe, expect, test } from "bun:test";

import { calendarPick } from "./ten-days-board";

describe("calendarPick", () => {
  const days = ["2026-10-27", "2026-10-28", "2026-10-29"];

  test("a night shown is selected", () => {
    expect(calendarPick({ choice: "10", days, start: null, date: "2026-10-28" })).toEqual(
      {
        kind: "select",
        day: "2026-10-28",
      },
    );
  });

  test("a night outside those shown starts a range; the next pick sets it, either way round", () => {
    expect(calendarPick({ choice: "10", days, start: null, date: "2026-10-02" })).toEqual(
      {
        kind: "start",
        day: "2026-10-02",
      },
    );
    expect(
      calendarPick({ choice: "10", days, start: "2026-10-09", date: "2026-10-02" }),
    ).toEqual({
      kind: "range",
      href: "/digital-twin/your-10-days?range=custom&from=2026-10-02&to=2026-10-09",
    });
  });

  test("in Custom even a night shown starts a range", () => {
    expect(
      calendarPick({ choice: "custom", days, start: null, date: "2026-10-28" }).kind,
    ).toBe("start");
  });
});
