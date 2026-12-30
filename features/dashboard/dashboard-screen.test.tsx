import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { DashboardScreen } from "./dashboard-screen";

const headings = (html: string): string[] =>
  [...html.matchAll(/<h[12][^>]*>([^<]+)<\/h[12]>/g)].map((match) => match[1]!);

const links = (html: string): string[] =>
  [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(
    (match) => `${match[2]} → ${match[1]}`,
  );

describe("DashboardScreen", () => {
  test("a title, then one section per part, each with its link", () => {
    const html = renderToStaticMarkup(createElement(DashboardScreen, { slots: {} }));
    expect(headings(html)).toEqual([
      "Dashboard",
      "Wearables",
      "Digital Twin",
      "Health map",
      "Chat",
    ]);
    expect(links(html)).toEqual([
      "Open Connectors → /customize/connectors",
      "Open the Digital Twin → /digital-twin",
      "Open the health map → /health-map",
      "Ask a new question → /",
    ]);
  });

  test("a slot shows inside its own section", () => {
    const html = renderToStaticMarkup(
      createElement(DashboardScreen, {
        slots: { twin: createElement("p", { id: "twin-slot" }, "Twin preview") },
      }),
    );
    const twin = html.slice(
      html.indexOf('aria-labelledby="dashboard-twin"'),
      html.indexOf('aria-labelledby="dashboard-map"'),
    );
    expect(twin).toContain('<p id="twin-slot">Twin preview</p>');
  });

  test("the twin section holds the Replay my day spot, with no link yet", () => {
    const html = renderToStaticMarkup(createElement(DashboardScreen, { slots: {} }));
    const twin = html.slice(
      html.indexOf('aria-labelledby="dashboard-twin"'),
      html.indexOf('aria-labelledby="dashboard-map"'),
    );
    const spot = twin.slice(twin.indexOf('id="replay-my-day"'));
    expect(spot).toContain("Replay my day");
    expect(spot).not.toContain("<a ");
  });
});
