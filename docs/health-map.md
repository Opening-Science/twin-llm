# Health map screen

`/health-map` shows the health map (`packages/health-map`) a few dots at a time. Every value on
it today is the synthetic person's; the page reads no personal record.

**An experiment.** The page is tried in rounds and is not finished. Round 4 has one layout for
Daily life:

1. **Answer first:** five everyday questions (`features/health-map/daily-questions.ts`), in a
   column beside the answer from lg and in one row that scrolls sideways on a phone. The answer
   leads in a sentence or two, then a drawing of just the links it rests on, each line marked
   with its amount ("38 min shorter"). The links follow in words: what was seen, what the amount
   was compared with ("12 days against 29"), how sure it is and what to look at next (`next`).
   Each figure is said once. Kind, reason, dates and source are one tap away under "Where this
   comes from". A missing `size` reads "not in the data yet" for a measured link and "the source
   gives no figure" for a research one. The answers are written for the synthetic person and
   tested against its map: every number in an answer stands on one of its links.
2. **All links** in the view, one each: the link's own first sentence, which names the condition
   and the direction ("After late training, sleep was shorter."), and the amount beside it. A
   link a model proposed says "Suggested, not accepted" on its row. Details on tap.
3. **See it as a map:** the whole view on a ring, on request. Labels sit outside the ring, so
   no line runs through one; each line carries its amount where it fits; phones get a tighter
   ring with shorter label lines, so the text stays legible; a dot with no line in
   the view is left out. The geometry is `features/health-map/drawing.ts`, and its tests check
   that no label touches a line or another label for every question and view.

**Arrows.** A measured link is drawn with an arrow from `from` (the condition: "after late
training") to `to` (what was measured). It reads "seen with", never "causes", and a
line under each drawing says so. A measurement of a single day, such as one scan, compares
nothing and has no arrow. Research links join a thing and what it is known by, with no
such order, so they have no arrow.

Filing is not a link: a dot the person added (exam week) shows "Added by you" with its dates on
the dot. A link the person writes themselves ("I sleep badly after flights") is one of the most
meaningful on the map: it is drawn and listed, marked "Added by you".

- **Address:** `/health-map?view=daily|body&organ=<twin organ key>&q=<question>`. Genes and Population stay
  out of the row until they exist. An unknown view opens Daily life; an unknown or missing organ just opens the page.
  An organ's dots are picked first and ringed.
- **Views** sit in a row of choices over the list. With the map shown, a view draws 6 to 12 dots
  on a ring and the lines between them: beside the list from lg, above it on a phone. The list is the way in for the keyboard and a screen reader; a line or a dot in the
  drawing selects the same row.
- **Lines** say where a link comes from: solid measured in the data, dashed from research,
  dotted population estimate, faint dots while a model only suggested
  it. The picked link is drawn in the primary colour.
- **The open row** adds the link's sentence, its sources (web addresses and DOIs open in a new
  tab), its dates (when it was made and, when known, the period its data covers), how sure it is
  and why, and which model suggested it.
- **A suggested link** reads "Suggested, not accepted" and offers Accept and Dismiss. Accepting
  keeps its kind, so its line then follows the evidence; Dismiss takes it off the page with an
  Undo, which stays when the view changes. The focus moves to Undo or to the link's row, and the
  answer above follows the choice. For now both hold on the page only; nothing is saved.
- **Dots hold no values.** Numbers stay in the record and are read through each dot's codes.
- **The dashboard** has a Health map section whose card points at one thing worth looking at: a
  link waiting for the person first, otherwise the newest link measured in the data.

The words and rules are pure functions in `features/health-map/map-screen-model.ts`, with tests.
