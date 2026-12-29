/** Every sentence the organ page shows, in one place. */
export const ORGAN_PAGE_COPY = {
  /** The way back to the Body page, whose name it is. */
  back: "Body",
  person: { name: "Demo person", kind: "synthetic data" },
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
  licence: "CC BY 4.0",
  /** A part picked on Body that the reference atlas here does not hold as a single part. */
  noPage:
    "This part has no page of its own yet: the reference atlas here does not hold it as a single part.",
} as const;
