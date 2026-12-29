/** Every sentence the organ page shows, in one place. */
export const ORGAN_PAGE_COPY = {
  /** The way back to the Body page, whose name it is. */
  back: "Body",
  /** Beside the person's name in the header: what kind of data the page shows. */
  personKind: "synthetic data",
  personLabel: "Whose page this is",
  nearby: "Nearby",
  sides: "Sides",
  inPicture: "In this picture",
  /** How many separate pieces of a part the picture draws. */
  pieces: (count: number) => `${count} pieces`,
  reference: (organ: string) =>
    `Reference anatomy from a donor atlas, not your own ${organ}.`,
  /** The 3D view's name for a screen reader. */
  viewLabel: (organ: string) => `${organ}, reference anatomy in 3D. Drag to turn it.`,
  loading: "Loading the reference anatomy…",
  failed: "The reference anatomy could not be loaded.",
  needsWebgl: "The 3D view needs WebGL.",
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
  areasNote: "The atlas names small regions; this app sorts them into these areas.",
  /** The two halves are one shape, so nobody reads a difference between them. */
  mirrorNote: "One half of this brain is a mirror copy of the other.",
  /** On an area's own page, which draws one half so that its inner side shows too. */
  oneHalf: "One half is shown, so you can turn it and see the inner side.",
  /** On the page of the deep parts: what the glass is, and that more lies inside. */
  insideNote:
    "The outer brain is drawn as glass, so you can see inside. The white matter and the smaller deep parts are not shown here; they have pages of their own.",
  /** Why these areas have a page and no name on the picture of the whole brain. */
  hiddenAreaNotes: {
    insula:
      "On the whole brain the insula is hidden in the fold between the frontal, parietal and temporal lobes.",
    "cingulate-gyrus":
      "On the whole brain the cingulate gyrus is hidden where the two halves face each other.",
    "parahippocampal-gyrus":
      "It lies on the inner underside of the temporal lobe, beside the hippocampus, and the picture of the whole brain does not name it.",
    "olfactory-areas":
      "They lie on the underside of the brain, and the picture of the whole brain does not name them.",
  },
  /** What the pages of the other parts inside the brain draw. */
  innerAreaNotes: {
    "white-matter":
      "The white matter of the forebrain and of the hindbrain is drawn as glass, so the tracts show through it.",
    "other-deep-parts":
      "These are separate small parts, not one structure; some lie side by side, others far apart.",
  },
  /** On a deep part's own page: a piece of the atlas that is not what its name says. */
  deepPartNotes: {
    thalamus:
      "“Rest of the thalamus” is what lies between the named regions; it is drawn as glass.",
    amygdala:
      "“Rest of the amygdala” is what lies between the named regions; it is drawn as glass.",
    hypothalamus:
      "“Rest of the hypothalamus” is the small piece that lies between the named regions.",
    "brain-ventricles":
      "The gap in front of the posterior horn is in the picture only: the atlas's region for it lies elsewhere.",
    "basal-ganglia": null,
    hippocampus: null,
  },
  /** Regions whose name in the atlas does not fit where they lie. */
  unnamed: (count: number) =>
    count === 1
      ? "One region is grey and has no name, because the atlas's name does not fit where it lies."
      : `${count} regions are grey and have no name, because the atlas's names do not fit where they lie.`,
  licence: "CC BY 4.0",
  /** The panel beside the picture, named as the drawing names it. */
  yourData: "Your data",
  dataLoading: "Loading the values…",
  dataNobody:
    "No synthetic cohort is loaded on this machine, so there are no values to show.",
  /** Whose values these are: a synthetic person's, as on Body. */
  dataFrom: (person: string) => `Lab values and vitals from ${person}.`,
  /** The person chosen on Body is not among the people read here. */
  dataUnknown:
    "The person chosen on Body is not among the synthetic people loaded on this machine.",
  /** On a person's own install: their values are not on this page yet. */
  dataOwn: "Your own values are not on this page yet.",
  dataNone: (organ: string) =>
    `No value in this person's record is linked to the ${organ} yet.`,
  /** Said once under the values where a line names the catalogue. */
  anchorNote:
    "Anchor v3 is the Open Science Foundation's catalogue of lab markers and their published ranges.",
  /** An area of the brain, where the file of its regions is not installed. */
  noRegions: "The brain's regions are not installed here, so this part cannot be shown.",
  /** A part picked on Body that the reference atlas here does not hold as a single part. */
  noPage:
    "This part has no page of its own yet: the reference atlas here does not hold it as a single part.",
} as const;
