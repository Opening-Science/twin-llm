import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { SubjectTitle } from "./subject-title";

/** A synthetic ref only; no person's data. */
const REF = "29bbf012-1111-4222-8333-444455556666";

describe("the title of a synthetic person's page (#1303)", () => {
  test("is their name, with the whole ref below it", () => {
    const html = renderToStaticMarkup(
      <SubjectTitle name="Synthetic person 34" subjectRef={REF} />,
    );
    expect(html).toMatch(/<h2[^>]*>Synthetic person 34<\/h2><p[^>]*>29bbf012-/);
    expect(html).toContain(`>${REF}</p>`);
  });

  test("is the ref alone for a subject without a number", () => {
    const html = renderToStaticMarkup(<SubjectTitle name={null} subjectRef={REF} />);
    expect(html).toMatch(new RegExp(`^<h2[^>]*>${REF}</h2>$`));
  });
});
