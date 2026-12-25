import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// docs/design-system.md, Popups: one popover for pickers, and the same look
// (popover background, 14 px corner, the float shadow, the popover layer) for
// the menus that float over the prompt.

const read = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("the Your Day date picker opens in the shared popover, not its own listeners", () => {
  const source = read("features/digital-twin/day/your-day-date-picker.tsx");
  expect(source).toContain('from "@/infrastructure/ui-kit/popover"');
  expect(source).toContain("<PopoverContent");
  expect(source).toContain("collisionPadding={16}");
  expect(source).toContain("--radix-popover-content-available-height");
  expect(source).not.toContain("document.addEventListener");
});

test.each([
  ["Sources", "features/compare/sources-menu.tsx"],
  ["Commands", "features/commands/command-palette.tsx"],
])("the %s menu has the shared popup look", (_name, path) => {
  const source = read(path);
  for (const name of [
    "bg-popover",
    "rounded-xl",
    "shadow-float",
    "z-(--layer-popover)",
  ]) {
    expect(source).toContain(name);
  }
  for (const name of ["shadow-md", "z-20", "max-h-64"]) {
    expect(source).not.toContain(name);
  }
});
