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
  /** The question box under "Your data", named as the drawing names it. */
  ask: "Ask about what you see",
  askLabel: (organ: string) => `Your question about the ${organ}`,
  /** Said under the box, so nobody thinks the model looks at the picture. */
  askHint:
    "Opens a new chat. The text model answers from the values on record; it does not see the picture.",
  askSend: "Ask",
  /** While the values above the box are being read: a question names whose they are. */
  askWaiting: "Loading the values…",
  asking: "Opening the chat…",
  askEmpty: "Write a question first.",
  askNoModels: "We can't reach the model list right now. Try again in a moment.",
  askFailed: "The question could not be sent. Try again in a moment.",
  /** A part picked on Body that the reference atlas here does not hold as a single part. */
  noPage:
    "This part has no page of its own yet: the reference atlas here does not hold it as a single part.",
} as const;
