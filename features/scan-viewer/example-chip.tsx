import { EXAMPLE_CHIP, exampleChipSource } from "./scan-viewer-copy";

/** "Example scan · open data, CC BY 4.0": whose scan this is, wherever one is shown. */
export const ExampleChip = ({ licence }: { licence: string | null }) => (
  <span className="border-border bg-card inline-flex max-w-full items-center gap-2 rounded-full border px-4 py-2 text-sm">
    <i aria-hidden="true" className="bg-primary inline-block size-2 rounded-full" />
    {EXAMPLE_CHIP}
    <span className="sr-only">, </span>
    <span className="text-muted-foreground">{exampleChipSource(licence)}</span>
  </span>
);
