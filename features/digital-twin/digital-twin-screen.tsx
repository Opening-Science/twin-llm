"use client";

import dynamic from "next/dynamic";
import { type ComponentProps, useEffect, useState } from "react";

import {
  isArkStatusPayload,
  type ArkStatusPayload,
} from "@/features/connectors/ark-status-view";
import type { BodyTwinPreview } from "./bodyloop-avatar";

import { type BodyViewRequest } from "./body-slices";
import { BodyLoopAvatar } from "./bodyloop-avatar";
import { GenomeAudit } from "./genome-audit";
import { GenomeHelixFallback } from "./genome-helix-fallback";
import { GenomeInventory } from "./genome-inventory";
import { GenomeReport } from "./genome-report";
import { sourceLines, twinSections, type TwinContext } from "./page-sections";
import {
  BODY_TWIN,
  BODY_TWIN_NOTE,
  GENOME_EMPTY,
  GENOME_NOTE,
  GENOME_TWIN,
  SOURCES_NOTE,
  TWIN_HERO_COPY,
} from "./twin-page-copy";
import { TwinWorkspacePanel } from "./twin-hero-stage";
import { type TwinLink } from "./twin-link";
import { useTwinPerson } from "./twin-person-selection";

import { type YourDayKit } from "./day/data/your-day-kit";
import { TwinKitCards } from "./twin-kit-cards";

/**
 * Digital Twin: the body twin first, with where its data comes from at the foot
 * of its panel, then the genome twin. The helix loads only on the client.
 */

const GenomeHelix = dynamic(
  () => import("./genome-helix").then((mod) => mod.GenomeHelix),
  { ssr: false, loading: () => <GenomeHelixFallback /> },
);

type DigitalTwinScreenProps = {
  readonly preview?: ArkStatusPayload;
  readonly bodyPreview?: BodyTwinPreview;
  /** Tests only: what the body viewer reports once its subject is known. */
  readonly contextPreview?: TwinContext;
  /** Tests only: a fixed phase for the rsid-genotypes report. */
  readonly reportPreview?: ComponentProps<typeof GenomeReport>["preview"];
  /** From the server environment; false skips the BodyLoop subjects call. */
  readonly bodyLoopConfigured?: boolean;
  readonly hero?: boolean;
  readonly background?: boolean;
  readonly kit?: YourDayKit | null;
  readonly link?: TwinLink | null;
  /** Opens the page's CT slices, where there are any (`body-slices.ts`). */
  readonly onSlices?: ComponentProps<typeof BodyLoopAvatar>["onSlices"];
  readonly viewRequest?: BodyViewRequest;
};

const SectionHead = ({
  title,
  note,
}: Readonly<{ title: string; note: string | null }>) => (
  <>
    <h2 className="font-display text-2xl tracking-tight">{title}</h2>
    {note ? (
      <p className="text-muted-foreground mt-2 max-w-xl text-[0.9375rem] leading-relaxed">
        {note}
      </p>
    ) : null}
  </>
);

const GenomeSection = ({
  status,
  reportPreview,
}: Readonly<{
  status: ArkStatusPayload | null;
  reportPreview?: ComponentProps<typeof GenomeReport>["preview"];
}>) => {
  const enabled = status?.enabled === true;
  return (
    <section className="mt-12">
      <SectionHead title={GENOME_TWIN} note={enabled ? GENOME_NOTE : null} />
      {!enabled ? (
        <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
          {GENOME_EMPTY}
        </p>
      ) : (
        <>
          <div className="mt-6">
            <GenomeHelix />
          </div>
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <GenomeReport preview={reportPreview} />
            <GenomeInventory status={status} />
            <GenomeAudit />
          </div>
        </>
      )}
    </section>
  );
};

/** Where this twin's data comes from, by part: in the Source fold at the panel's foot. */
const SourcesList = ({ lines }: Readonly<{ lines: ReturnType<typeof sourceLines> }>) => (
  <>
    <p className="text-muted-foreground text-xs">{SOURCES_NOTE}</p>
    <dl className="mt-1 grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
      {lines.map((line) => (
        <div key={line.label} className="contents">
          <dt className="text-muted-foreground">{line.label}</dt>
          <dd>{line.text}</dd>
        </div>
      ))}
    </dl>
  </>
);

export const DigitalTwinScreen = ({
  preview,
  bodyPreview,
  contextPreview,
  reportPreview,
  bodyLoopConfigured,
  hero = false,
  background = false,
  kit = null,
  link = null,
  onSlices,
  viewRequest,
}: DigitalTwinScreenProps) => {
  const person = useTwinPerson();
  const [payload, setPayload] = useState<ArkStatusPayload | null>(preview ?? null);
  const [context, setContext] = useState<TwinContext | null>(contextPreview ?? null);

  useEffect(() => {
    if (preview !== undefined) return;
    let cancelled = false;
    void fetch("/api/ark/status")
      .then((response) => (response.ok ? response.json() : null))
      .then((value: unknown) => {
        if (cancelled || !isArkStatusPayload(value)) return;
        setPayload(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [preview]);

  const status = preview !== undefined ? (preview ?? null) : payload;
  const plan = twinSections({ context, genomeEnabled: status?.enabled === true });
  const lines =
    context && plan.sections.includes("sources")
      ? sourceLines(context, plan.empty)
      : null;
  const viewer = (
    <BodyLoopAvatar
      sources={lines ? <SourcesList lines={lines} /> : undefined}
      preview={bodyPreview}
      onContext={setContext}
      bodyLoopConfigured={bodyLoopConfigured}
      hero={hero}
      link={link}
      onSlices={onSlices}
      viewRequest={viewRequest}
      background={background}
      initialSubjectId={person?.subjectId}
      initialPersonRef={person?.demoPersonRef}
      onSubjectChange={person?.onSubjectChange}
      onDemoPersonChange={person?.onDemoPersonChange}
      belowStage={
        kit
          ? (measured) => (
              <TwinKitCards
                kit={kit}
                demo={(context?.subject ?? "demo") === "demo"}
                measured={measured}
              />
            )
          : undefined
      }
    />
  );
  const genome = <GenomeSection status={status} reportPreview={reportPreview} />;

  return hero ? (
    <>
      <TwinWorkspacePanel>
        <section
          hidden={background}
          aria-label={TWIN_HERO_COPY.controls}
          tabIndex={0}
          className="twin-workspace-controls twin-workspace-content twin-body-entrance surface min-w-0 p-3"
        >
          <SectionHead title={BODY_TWIN} note={BODY_TWIN_NOTE} />
          {viewer}
        </section>
      </TwinWorkspacePanel>
      <div className="twin-workspace-content twin-body-entrance">{genome}</div>
    </>
  ) : (
    <>
      <section className="mt-6">
        <SectionHead title={BODY_TWIN} note={BODY_TWIN_NOTE} />
        <div className="surface mt-4 px-4 py-5">{viewer}</div>
      </section>
      {genome}
    </>
  );
};
