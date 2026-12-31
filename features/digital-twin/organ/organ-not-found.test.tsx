import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { OrganNotFound } from "./organ-not-found";
import { ORGAN_PAGE_COPY as COPY } from "./organ-page-copy";

describe("an address without an organ page", () => {
  test("asks about the organ whose name is close, and links to it", () => {
    const html = renderToStaticMarkup(
      <OrganNotFound near={[{ label: "Brain", href: "/digital-twin/organ/brain" }]} />,
    );
    expect(html).toContain(COPY.noSuchOrgan);
    expect(html).toContain(COPY.didYouMean);
    expect(html).toContain('href="/digital-twin/organ/brain"');
    expect(html).not.toContain(COPY.noPage);
  });

  test("with no name close, it says that the part has no page yet", () => {
    const html = renderToStaticMarkup(<OrganNotFound near={[]} />);
    expect(html).toContain(COPY.noPage);
    expect(html).not.toContain(COPY.didYouMean);
  });
});
