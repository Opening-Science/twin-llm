import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import {
  DEMO_PERSON_A,
  DEMO_TEN_DAYS,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { dayCards } from "@/packages/query-tools/replay/sleep-cards";

import { RecapCopyProvider } from "./recap-copy-context";
import { RecapCardBody } from "./recap-cards";
import { OWN_RECAP, RECAP_COPY as COPY, type RecapViewer } from "./recap-copy";
import { recapDemoDays } from "./recap-demo";
import { buildRecap, RECAP_PERIODS } from "./recap-model";
import { RecapOpen, recapHref } from "./recap-open";

const night = dayCards(demoReplayDays(DEMO_PERSON_A), DEMO_TEN_DAYS.at(-1)!);
const lastNight = { stages: night.stages, score: night.score };

describe("RecapCardBody", () => {
  test("every card of every period draws its one big message", () => {
    for (const period of RECAP_PERIODS) {
      const recap = buildRecap(recapDemoDays(), period, lastNight);
      for (const card of recap.cards) {
        const html = renderToStaticMarkup(
          <RecapCardBody
            card={card}
            period={period}
            live={false}
            reduced
            periodHref={(one) => `/digital-twin/recap?period=${one}`}
          />,
        );
        expect(html.length).toBeGreaterThan(0);
        if (card.kind === "headline") {
          expect(html).toContain(card.count ? card.count.rest : card.share.big);
        }
      }
    }
  });

  test("the trail card says whose walk it is: synthetic, yours or a subject's", () => {
    const trail = buildRecap(recapDemoDays(), "30d", lastNight).cards.find(
      (card) => card.kind === "trail",
    )!;
    const draw = (viewer?: RecapViewer) => {
      const body = (
        <RecapCardBody
          card={viewer === undefined ? trail : { ...trail, imported: true }}
          period="30d"
          live={false}
          reduced
          periodHref={(one) => `/digital-twin/recap?period=${one}`}
        />
      );
      return renderToStaticMarkup(
        viewer === undefined ? (
          body
        ) : (
          <RecapCopyProvider viewer={viewer}>{body}</RecapCopyProvider>
        ),
      );
    };
    expect(draw()).toContain("Synthetic route");
    expect(draw()).toContain("zooms down to a synthetic walk");
    const own = draw(OWN_RECAP);
    expect(own).toContain("Your route, from your GPX files");
    expect(own).toContain("zooms down to your walk");
    expect(own).not.toContain("ynthetic");
    const theirs = draw({ kind: "subject", name: "Alex" });
    expect(theirs).toContain("Alex&#x27;s route, from imported GPX files");
    expect(theirs).toContain("zooms down to Alex&#x27;s walk");
    expect(theirs).not.toContain("Your route");
  });

  test("the intro offers every period and marks the open one", () => {
    const recap = buildRecap(recapDemoDays(), "30d", lastNight);
    const html = renderToStaticMarkup(
      <RecapCardBody
        card={recap.cards[0]!}
        period="30d"
        live={false}
        reduced={false}
        periodHref={(one) => `/digital-twin/recap?period=${one}`}
      />,
    );
    for (const period of RECAP_PERIODS) expect(html).toContain(`period=${period}`);
    expect(html).toMatch(/aria-current="page"[^>]*>30d</);
    expect(html).toContain("Synthetic demo data");
    expect(html).toContain("Twin Recap");
  });

  test("the sleep card draws last night with the chart kit's hypnogram", () => {
    const recap = buildRecap(recapDemoDays(), "7d", lastNight);
    const sleep = recap.cards.find((card) => card.kind === "sleep")!;
    const html = renderToStaticMarkup(
      <RecapCardBody
        card={sleep}
        period="7d"
        live={false}
        reduced
        periodHref={() => ""}
      />,
    );
    expect(html).toContain("Last night");
    expect(html).toContain("<svg");
  });
});

test("the Twin Recap button opens the last seven days", () => {
  const html = renderToStaticMarkup(<RecapOpen />);
  expect(html).toContain('href="/digital-twin/recap?period=7d"');
  expect(html).toContain("Twin Recap");
});

test("the Twin Recap button carries the person picked on the twin page", () => {
  expect(recapHref("synthetic-subject-b")).toBe(
    "/digital-twin/recap?subject=synthetic-subject-b&period=7d",
  );
  expect(recapHref(undefined)).toBe("/digital-twin/recap?period=7d");
});

test("next steps say which card suggested them and jump back to it", () => {
  const recap = buildRecap(recapDemoDays(), "7d", lastNight);
  const steps = recap.cards.find((card) => card.kind === "steps")!;
  const html = renderToStaticMarkup(
    <RecapCardBody
      card={steps}
      period="7d"
      live={false}
      reduced
      periodHref={() => ""}
      onJump={() => undefined}
    />,
  );
  expect(html).toMatch(/<button[^>]*>from (Sleep|Activity|Your rhythm)<\/button>/);
});

test("the closing card shows your twin, three numbers, and says it is not clinical advice", () => {
  const recap = buildRecap(recapDemoDays(), "7d", lastNight);
  const share = recap.cards.find((card) => card.kind === "share")!;
  const html = renderToStaticMarkup(
    <RecapCardBody card={share} period="7d" live={false} reduced periodHref={() => ""} />,
  );
  expect(share.kind === "share" && share.stats).toHaveLength(3);
  expect(html).toContain("not clinical advice");
});

describe("the closing card's small print", () => {
  const recap = buildRecap(recapDemoDays(), "30d", lastNight);
  const share = recap.cards.find((card) => card.kind === "share")!;
  const closing = (note?: string) =>
    renderToStaticMarkup(
      <RecapCardBody
        card={share}
        period="30d"
        live={false}
        reduced
        periodHref={(one) => `/digital-twin/recap?period=${one}`}
        note={note}
      />,
    );

  test("is the opening card's line: synthetic data on the demo", () => {
    expect(closing()).toContain(COPY.synthetic);
    expect(closing()).not.toContain("TwinLLM ·");
  });

  test("names the person's own data when the story passes it", () => {
    expect(closing(COPY.own)).toContain(COPY.own);
  });

  test("the closing and walking cards say they draw the demo body, when told to", () => {
    const recap = buildRecap(recapDemoDays(), "30d", lastNight);
    const line =
      "Your own readings. The demo body is a reference body, not a scan of you";
    for (const kind of ["share", "pace"] as const) {
      const card = recap.cards.find((one) => one.kind === kind);
      if (card === undefined) throw new Error(`no ${kind} card in the demo recap`);
      const render = (demoNote?: string) =>
        renderToStaticMarkup(
          <RecapCardBody
            card={card}
            period="30d"
            live={false}
            reduced
            periodHref={(one) => `/digital-twin/recap?period=${one}`}
            note={COPY.own}
            demoNote={demoNote}
          />,
        );
      expect(render(`${line} · not clinical advice`)).toContain(line);
      expect(render()).not.toContain(line);
    }
  });
});
