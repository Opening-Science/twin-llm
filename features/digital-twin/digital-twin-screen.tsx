"use client";

import dynamic from "next/dynamic";
import { type ComponentProps, useEffect, useId, useState } from "react";

import {
  isArkStatusPayload,
  type ArkStatusPayload,
} from "@/features/connectors/ark-status-view";
import {
  CollapsiblePanel,
  usePanelOpen,
} from "@/infrastructure/ui-kit/collapsible-panel";
import type { BodyTwinPreview } from "./bodyloop-avatar";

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
  SOURCES_PANEL,
  SOURCES_TITLE,
  TWIN_HERO_COPY,
} from "./twin-page-copy";
import { TwinWorkspacePanel } from "./twin-hero-stage";
import { useTwinPerson } from "./twin-person-selection";

import { type YourDayKit } from "./day/data/your-day-kit";
import { TwinKitCards } from "./twin-kit-cards";

const SOURCES_PANEL_ID = "twin-sources";

/**
 * Digital Twin: the body twin first and full width, then where its data comes
 * from, then the genome twin. The body section is always the first element of
 * the page, so Sources appearing below it never remounts the 3D view. The
 * helix loads only on the client.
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

const SourcesList = ({ lines }: Readonly<{ lines: ReturnType<typeof sourceLines> }>) => {
  const [open, onToggle] = usePanelOpen(SOURCES_PANEL_ID);
  return (
    <CollapsiblePanel
      label={SOURCES_PANEL}
      open={open}
      onToggle={onToggle}
      className="twin-panel mt-3"
    >
      <dl className="grid gap-x-6 gap-y-2 px-1.5 pb-1.5 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
        {lines.map((line) => (
          <div key={line.label} className="contents">
            <dt className="text-muted-foreground">{line.label}</dt>
            <dd>{line.text}</dd>
          </div>
        ))}
      </dl>
    </CollapsiblePanel>
  );
};

const SourcesSection = ({
  lines,
}: Readonly<{ lines: ReturnType<typeof sourceLines> | null }>) => {
  const title = useId();
  return (
    <section aria-labelledby={title} className="surface twin-timeline-panel mt-2">
      <h2 id={title} className="font-medium">
        {SOURCES_TITLE}
      </h2>
      <p className="text-muted-foreground mt-1 text-sm">{SOURCES_NOTE}</p>
      {lines && <SourcesList lines={lines} />}
    </section>
  );
};

export const DigitalTwinScreen = ({
  preview,
  bodyPreview,
  contextPreview,
  reportPreview,
  bodyLoopConfigured,
  hero = false,
  background = false,
  kit = null,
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
  const viewer = (
    <BodyLoopAvatar
      preview={bodyPreview}
      onContext={setContext}
      bodyLoopConfigured={bodyLoopConfigured}
      hero={hero}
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
  const lines =
    context && plan.sections.includes("sources")
      ? sourceLines(context, plan.empty)
      : null;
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
      <div className="twin-workspace-content twin-body-entrance">
        <SourcesSection lines={lines} />
        {genome}
      </div>
    </>
  ) : (
    <>
      <section className="mt-6">
        <SectionHead title={BODY_TWIN} note={BODY_TWIN_NOTE} />
        <div className="surface mt-4 px-4 py-5">{viewer}</div>
      </section>
      {lines && (
        <section className="mt-12">
          <SectionHead title={SOURCES_TITLE} note={SOURCES_NOTE} />
          <SourcesList lines={lines} />
        </section>
      )}
      {genome}
    </>
  );
};
