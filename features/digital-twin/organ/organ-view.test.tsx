import { describe, expect, test } from "bun:test";
import { type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import {
  OrganPicture,
  OrganPictureFacts,
  type OrganView,
  OrganViewProvider,
} from "./organ-view";

const page = (start: OrganView, scan: boolean) => {
  const part = (node: ReactNode) => (scan ? node : null);
  return renderToStaticMarkup(
    <OrganViewProvider start={start}>
      <OrganPicture stage={<i>atlas picture</i>} scan={part(<i>scan picture</i>)} />
      <OrganPictureFacts stage={<i>atlas facts</i>} scan={part(<i>scan facts</i>)} />
    </OrganViewProvider>,
  );
};

describe("3D | Scan on an organ's page", () => {
  test("opens in 3D, and reads no scan before it is asked for", () => {
    const html = page("3d", true);
    expect(html).toContain(`aria-label="${ORGAN_PAGE_COPY.viewSwitch}"`);
    expect(html).toMatch(/aria-pressed="true"[^>]*>3D</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Scan</);
    expect(html).toContain("atlas facts");
    expect(html).not.toContain("scan picture");
    expect(html).not.toContain("scan facts");
  });

  test("on Scan the panel speaks of the scan, and the 3D picture waits hidden", () => {
    const html = page("scan", true);
    expect(html).toContain('<div hidden=""><i>atlas picture</i></div>');
    expect(html).toContain("<div><i>scan picture</i></div>");
    expect(html).toContain("scan facts");
    expect(html).not.toContain("atlas facts");
  });

  test("an organ that no scan shows has no switch, whatever was asked", () => {
    for (const start of ["3d", "scan"] as const) {
      const html = page(start, false);
      expect(html).toBe("<i>atlas picture</i><i>atlas facts</i>");
    }
  });
});
