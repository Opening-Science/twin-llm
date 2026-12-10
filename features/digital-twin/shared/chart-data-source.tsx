"use client";

import { Info } from "lucide-react";
import { useRef, useState } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/infrastructure/ui-kit/popover";

import { YOUR_DAY_COPY, YOUR_TEN_DAYS_COPY } from "../twin-page-copy";

const COPY = YOUR_DAY_COPY.dataSource;
const TEN = YOUR_TEN_DAYS_COPY;

export const PROVENANCE_LABEL = {
  measured: TEN.measured,
  derived: TEN.derived,
  synthetic: TEN.syntheticTag,
  entered: TEN.enteredTag,
  imported: COPY.imported,
} as const;

export function ChartDataSource({
  kind,
  note,
}: Readonly<{ kind: keyof typeof PROVENANCE_LABEL; note?: string }>) {
  const label = PROVENANCE_LABEL[kind];
  const trigger = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLDialogElement | null>(null);

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) setContainer(trigger.current?.closest("dialog") ?? null);
      }}
    >
      <PopoverTrigger
        ref={trigger}
        type="button"
        aria-label={COPY.button(label)}
        data-chart-source={kind}
        className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-ring relative z-2 grid size-8 shrink-0 place-items-center rounded-md focus-visible:outline-2"
      >
        <Info aria-hidden="true" className="size-4" />
      </PopoverTrigger>
      <PopoverContent
        container={container}
        align="end"
        aria-label={COPY.button(label)}
        className="max-w-[calc(100vw-2rem)] space-y-1 p-3 text-sm"
      >
        <p className="font-medium">{label}</p>
        <p className="text-muted-foreground">{COPY.explanation[kind]}</p>
        {note && <p className="text-muted-foreground wrap-break-word">{note}</p>}
      </PopoverContent>
    </Popover>
  );
}
