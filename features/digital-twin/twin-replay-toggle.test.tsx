import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { TwinReplayToggle } from "./twin-replay-toggle";

test("Twin Replay opens Your Day without scrolling the shared stage", () => {
  const html = renderToStaticMarkup(<TwinReplayToggle open={false} />);
  expect(html).toContain('href="/digital-twin/your-day"');
  expect(html).toContain("Twin Replay");
  expect(html).not.toContain("Close replay");
});

test("while replay is open, the same button closes it back to Your Twin", () => {
  const html = renderToStaticMarkup(<TwinReplayToggle open />);
  expect(html).toContain('href="/digital-twin"');
  expect(html).toContain("Close replay");
  expect(html).not.toContain("Twin Replay");
});
