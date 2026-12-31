/** Every sentence the organ page shows, in one place. */
export const ORGAN_PAGE_COPY = {
  /** The way back to the Body page, whose name it is. */
  back: "Body",
  /** In the header until the person's name, which says it too, is read. */
  personKind: "Synthetic data",
  personLabel: "Whose page this is",
  nearby: "Nearby",
  sides: "Sides",
  inPicture: "In this picture",
  reference: (organ: string) =>
    `Reference anatomy from a donor atlas, not your own ${organ}.`,
  /** The 3D view's name for a screen reader. */
  viewLabel: (organ: string) => `${organ}, reference anatomy in 3D. Drag to turn it.`,
  loading: "Loading the reference anatomy…",
  failed: "The 3D model didn't load.",
  needsWebgl: "Your browser can't show 3D here. Try another browser.",
  retry: "Try again",
  /** The list of names on the picture, for a screen reader. */
  namedParts: "Parts named in the picture",
  /** On a narrow picture the parts carry numbers; a tap shows the name. */
  tapNumber: "Tap a number for its name",
  /** The same numbers with their names, in a row under a narrow picture. */
  numbersBelow: "The numbers in the picture",
  /** A numbered part for a screen reader, which needs no tap: "2: Renal pelvis". */
  numberedPart: (number: number, name: string) => `${number}: ${name}`,
  /** The brain's lobes and the parts beside them, for a screen reader. */
  areas: "Areas of the brain",
  /** Who sorted them: the atlas names small regions and no lobes. */
  areasNote: "The atlas maps small regions, and TwinLLM groups them into these areas.",
  /** The two halves are one shape, so nobody reads a difference between them. */
  mirrorNote: "One half of this brain is a mirror copy of the other.",
  /** On an area's own page, which draws one half so that its inner side shows too. */
  oneHalf: "One half is shown, so you can turn it and see the inner side.",
  /** Regions whose name in the atlas does not fit where they lie. */
  unnamed: (count: number) =>
    count === 1
      ? "One region is grey and has no name, because the atlas's name doesn't fit where it lies."
      : `${count} regions are grey and have no name, because the atlas's names don't fit where they lie.`,
  licence: "CC BY 4.0",
  /** The panel beside the picture, named as the drawing names it. */
  yourData: "Your data",
  dataLoading: "Loading the values…",
  dataNobody: "No synthetic people are loaded yet, so there are no values to show.",
  /** The person chosen on Body is not among the people read here. */
  dataUnknown: "The person you chose on Body isn't loaded here.",
  /** On a person's own install: their values are not on this page yet. */
  dataOwn: "Your own values aren't on this page yet.",
  dataNone: (organ: string) => `No values for the ${organ} yet.`,
  /** Said once under the values where a line names the catalogue. */
  anchorNote:
    "Anchor v3 is the Open Science Foundation's list of lab markers and their published ranges.",
  /** Once under the values, in place of a line under each that has no range. */
  noRange: (values: number, without: number) =>
    without < values
      ? "Where no range is shown, there isn't one to compare with yet."
      : values === 1
        ? "There's no range to compare this with yet."
        : "There are no ranges to compare these with yet.",
  /** An area of the brain, where the file of its regions is not installed. */
  noRegions: "The brain's regions aren't installed here, so this part can't be shown.",
  /** A part picked on Body that the reference atlas here does not hold as a single part. */
  noPage:
    "This part doesn't have its own page yet, because the atlas doesn't show it as a single part.",
  /** An address that is no organ's, but close to one's. */
  noSuchOrgan: "There is no organ page with that name.",
  didYouMean: "Did you mean",
} as const;
