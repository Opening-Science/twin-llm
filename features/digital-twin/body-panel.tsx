"use client";

import { useEffect, useRef, type ReactNode, type Ref } from "react";

import type { VitronicPropertyRow } from "@/features/vitronic/vitronic-status-view";
import {
  formatMetricValue,
  formatNumber,
  measureKindFor,
  propertyLabel,
  withUnit,
} from "@/infrastructure/format-measure";
import { cn } from "@/infrastructure/ui";
import { Button } from "@/infrastructure/ui-kit/button";
import { Field } from "@/infrastructure/ui-kit/field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/infrastructure/ui-kit/tabs";
import type { StoredMarker, StoredMeasure } from "@/packages/vitronic/geometry";
import { BIOMARKERS_TAB, NO_VALUE_SECTION } from "./biomarkers/biomarker-copy";
import { BiomarkerDetail, BiomarkerSource } from "./biomarkers/biomarker-detail";
import { noValueOpen, splitByValue, valueCountLine } from "./biomarkers/biomarker-rows";
import { type BiomarkerTabModel } from "./biomarkers/use-biomarker-tab";
import { nearestNames } from "./nearest-name";
import { type PanelAction, type PanelState } from "./panel-state";
import { groupedMarkerRows, groupedMeasureRows, measureValueText } from "./scan-overlays";

export const BODY_PANEL_LABEL = "Scan details";
export const PANEL_SEARCH_LABEL = "Search";
/** What each tab's search finds, shown in the empty field. */
export const PANEL_SEARCH_HINT: Readonly<Record<PanelTab, string>> = {
  parts: "Find an organ or body system",
  biomarkers: "Find a biomarker",
  measures: "Find a measurement",
};
/** For an atlas that is one mesh per system: no organ of its own to find. */
export const PANEL_SEARCH_SYSTEMS = "Find a body system";
export const PANEL_EMPTY = "None shown.";
export const PANEL_NO_MATCH = "Nothing matches.";
/** Before the organs or systems whose names are close to a misspelled one. */
export const PANEL_DID_YOU_MEAN = "Did you mean";
/** What an open panel says when it has nothing to list yet. */
export const PANEL_PICK_PROMPT = "Click a part of the body to see its details.";
/** Taken apart, a click picks nothing. */
export const PANEL_APART_PROMPT = "Move the slider to Whole to pick a part.";
/** The CT reference has no parts to pick and no slider. */
export const PANEL_CT_PROMPT = "Choose Body or Organs to pick a part.";
/** What the empty Parts tab says; undefined leaves the usual line about a click. */
export const partsPrompt = (
  shown: Readonly<{ ct: boolean; apart: boolean }>,
): string | undefined =>
  shown.ct ? PANEL_CT_PROMPT : shown.apart ? PANEL_APART_PROMPT : undefined;

const PANEL_TABS = [
  { value: "parts", label: "Parts" },
  { value: "biomarkers", label: BIOMARKERS_TAB },
  { value: "measures", label: "Measurements" },
] as const;

export type PanelTab = (typeof PANEL_TABS)[number]["value"];

/** The sections of a scan's Measurements tab, in order. */
const SCAN_SECTIONS = [
  { key: "properties", label: "Properties" },
  { key: "markers", label: "Markers" },
  { key: "measures", label: "Measurements" },
] as const;

type ScanSection = (typeof SCAN_SECTIONS)[number]["key"];
type ScanLists = Readonly<Record<ScanSection, readonly PanelRow[]>>;

/** The Parts tab: the part picked on the body, then the atlas's parts to light. */
export type PartsModel = Readonly<{
  /** The picked part's card; null with nothing picked. */
  card: ReactNode;
  /** The loaded atlas's organs and systems; empty while the organs do not show. */
  rows: readonly PanelRow[];
  /** The rows are whole systems only, no single organs. */
  systemsOnly?: boolean | undefined;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Said over the rows, such as that the lit part is hidden. */
  note: string | null;
  /** Said with no card and no rows, instead of what a click does. */
  prompt?: string | undefined;
}>;

/**
 * The list under the tabs and the search: the one part that scrolls, except in
 * Your Twin, where the whole panel or the page does (globals.css). It
 * has no height of its own: beside the inline 3D view the panel has the
 * view's height (`.twin-side-panel` in globals.css) and in the environment
 * the rail's, so the list takes what is left; standing alone on the page it
 * grows with its rows and the page scrolls instead.
 */
const SCROLL_AREA =
  "twin-body-panel-list min-h-0 flex-1 overflow-y-auto overscroll-contain";

/**
 * UI-only rounding; stored SI values stay as received. A unit with a known kind
 * (kg) uses that kind's precision; m, m² and m³ keep two decimals, so a volume
 * of 0.065 m³ does not collapse to 0.1.
 */
export const formatPropertyDisplay = (
  row: Pick<VitronicPropertyRow, "value" | "unit">,
): string => {
  if (measureKindFor("", row.unit) !== null)
    return formatMetricValue({ key: "", value: row.value, unit: row.unit });
  return withUnit(formatNumber(row.value, 2), row.unit);
};

export type PanelRow = Readonly<{
  id: string;
  label: string;
  value: string | null;
  group: string | null;
  /** More words the search matches, beyond label, id and group. */
  search?: string;
}>;

export type PanelGroup<R extends PanelRow = PanelRow> = Readonly<{
  group: string | null;
  rows: readonly R[];
}>;

export const propertyRows = (
  properties: readonly VitronicPropertyRow[],
): readonly PanelRow[] =>
  properties.map((row) => ({
    id: row.path,
    label: propertyLabel(row.path),
    value: formatPropertyDisplay(row),
    group: null,
  }));

export const markerRows = (markers: readonly StoredMarker[]): readonly PanelRow[] =>
  groupedMarkerRows(markers).flatMap((entry) =>
    entry.rows.map((row) => ({
      id: row.path,
      label: row.label,
      value: null,
      group: entry.group,
    })),
  );

export const measureRows = (measures: readonly StoredMeasure[]): readonly PanelRow[] =>
  groupedMeasureRows(measures).flatMap((entry) =>
    entry.rows.map((row) => ({
      id: row.path,
      label: row.label,
      value: measureValueText(row),
      group: entry.group,
    })),
  );

/** Every word of the query must appear in the label, the path, the group or the search words. */
export const filterRows = <R extends PanelRow>(
  rows: readonly R[],
  query: string,
): readonly R[] => {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return rows;
  return rows.filter((row) => {
    const text = [row.label, row.id, row.group ?? "", row.search ?? ""]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });
};

/** Consecutive rows of one group under one heading. */
export const groupPanelRows = <R extends PanelRow>(
  rows: readonly R[],
): readonly PanelGroup<R>[] =>
  rows.reduce<readonly PanelGroup<R>[]>((groups, row) => {
    const last = groups.at(-1);
    return last && last.group === row.group
      ? [...groups.slice(0, -1), { group: last.group, rows: [...last.rows, row] }]
      : [...groups, { group: row.group, rows: [row] }];
  }, []);

/** Escape clears a selection. Returns whether it did, so the caller can stop the key. */
export const clearOnEscape = (
  key: string,
  selectedId: string | null,
  onSelect: (id: string | null) => void,
): boolean => {
  if (key !== "Escape" || selectedId === null) return false;
  onSelect(null);
  return true;
};

/** Whether this Escape empties the search: first what is being typed, then what is lit. */
export const escapeEmptiesSearch = (
  key: string,
  target: Readonly<{ tagName?: string; type?: string }>,
  query: string,
): boolean =>
  key === "Escape" &&
  target.tagName === "INPUT" &&
  target.type === "search" &&
  query !== "";

type RowHandlers = Readonly<{
  onSelect: (id: string | null) => void;
  /** Scan rows light their 3D item on hover; biomarker rows light only on select. */
  onHover?: (id: string | null) => void;
}>;

/** The accent tint of the pressed toolbar buttons and anatomy chips, without their border. */
const ROW =
  "hover:bg-muted/60 aria-pressed:text-foreground aria-pressed:bg-[color-mix(in_oklab,var(--primary)_12%,transparent)] w-full justify-between gap-2 text-left";

/** Clicking the selected row again clears it; hover and focus light the 3D item. */
export const PanelRowButton = ({
  row,
  selected,
  onSelect,
  onHover,
  detail,
}: RowHandlers & Readonly<{ row: PanelRow; selected: boolean; detail?: ReactNode }>) => {
  const line = (
    <>
      <span className="min-w-0 truncate">{row.label}</span>
      {row.value === null ? null : (
        <span className="shrink-0 tabular-nums">{row.value}</span>
      )}
    </>
  );
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-pressed={selected}
      className={detail ? `${ROW} flex-col items-stretch` : ROW}
      onClick={() => onSelect(selected ? null : row.id)}
      onMouseEnter={onHover && (() => onHover(row.id))}
      onMouseLeave={onHover && (() => onHover(null))}
      onFocus={onHover && (() => onHover(row.id))}
      onBlur={onHover && (() => onHover(null))}
    >
      {detail ? (
        <>
          <span className="flex justify-between gap-2">{line}</span>
          {detail}
        </>
      ) : (
        line
      )}
    </Button>
  );
};

const PropertyList = ({ rows }: Readonly<{ rows: readonly PanelRow[] }>) => (
  <ul className="text-xs">
    {rows.map((row) => (
      <li key={row.id} className="flex justify-between gap-2 px-2.5 py-1">
        <span className="min-w-0 truncate">{row.label}</span>
        <span className="shrink-0 tabular-nums">{row.value}</span>
      </li>
    ))}
  </ul>
);

const GroupedList = <R extends PanelRow>({
  rows,
  selectedId,
  detailFor,
  selectedRef,
  ...handlers
}: RowHandlers &
  Readonly<{
    rows: readonly R[];
    selectedId: string | null;
    detailFor?: (row: R) => ReactNode;
    /** On the selected row's item, so it can be scrolled into view. */
    selectedRef?: Ref<HTMLLIElement>;
  }>) =>
  groupPanelRows(rows).map((entry) => (
    <div key={entry.group ?? "rows"} className="mb-2">
      <p className="text-muted-foreground px-2.5 text-xs capitalize">{entry.group}</p>
      <ul>
        {entry.rows.map((row) => (
          <li key={row.id} ref={selectedId === row.id ? selectedRef : undefined}>
            <PanelRowButton
              row={row}
              selected={selectedId === row.id}
              detail={detailFor?.(row)}
              {...handlers}
            />
          </li>
        ))}
      </ul>
    </div>
  ));

const BiomarkerList = ({
  model,
  rows,
  query,
  otherOpen,
  onOther,
}: Readonly<{
  model: BiomarkerTabModel;
  /** The rows the search left. */
  rows: BiomarkerTabModel["rows"];
  query: string;
  otherOpen: boolean;
  onOther: (open: boolean) => void;
}>) => {
  const { withValues, without } = splitByValue(rows);
  // A row picked on the organ card can sit far down, or in the closed section,
  // which `noValueOpen` opens first; then it is brought into view.
  const selectedRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [model.selectedId]);
  const open = noValueOpen({
    userOpen: otherOpen,
    query,
    matches: without.length,
    selectedInside: without.some((row) => row.id === model.selectedId),
  });
  const list = (shown: BiomarkerTabModel["rows"]) => (
    <GroupedList
      rows={shown}
      selectedId={model.selectedId}
      selectedRef={selectedRef}
      onSelect={model.onSelect}
      detailFor={(row) => (
        <BiomarkerDetail
          row={row}
          notes={row.id === model.selectedId ? model.notes : []}
        />
      )}
    />
  );
  return (
    <>
      <BiomarkerSource model={model} />
      <p className="text-muted-foreground mb-2 px-2.5 text-xs">
        {valueCountLine(model.rows)}
      </p>
      {rows.length === 0 ? (
        <p className="text-muted-foreground px-2.5 py-1 text-xs">{PANEL_NO_MATCH}</p>
      ) : null}
      {list(withValues)}
      {without.length > 0 ? (
        <details
          open={open}
          // React only writes `open` when the prop changes. A click that closes the
          // section while a search or the selected row holds it open leaves the
          // element closed with the prop still true; the key remounts it for the
          // next search or selection, so that one opens it again.
          key={open ? `open:${query}:${model.selectedId ?? ""}` : "closed"}
          // The browser fires this for the initial `open` too; only a change from
          // what is shown is the person's choice.
          onToggle={(event) => {
            if (event.currentTarget.open !== open) onOther(event.currentTarget.open);
          }}
        >
          <summary className="cursor-pointer px-2.5 py-1 text-xs font-medium">
            {NO_VALUE_SECTION}
          </summary>
          {list(without)}
        </details>
      ) : null}
    </>
  );
};

export type BodyPanelProps = Partial<Pick<RowHandlers, "onSelect">> &
  Readonly<{
    properties: readonly VitronicPropertyRow[];
    markers: readonly StoredMarker[];
    measures: readonly StoredMeasure[];
    selectedId: string | null;
    /** The Parts tab shows only when given: beside the inline 3D view. */
    parts?: PartsModel;
    /** The Biomarkers tab shows only when given. */
    biomarkers?: BiomarkerTabModel;
    /** Which tabs to offer; the Demo has no scan, so it shows Parts and Biomarkers. */
    tabs?: readonly PanelTab[];
    /** Search, tab and hover, kept by the viewer (panel-state.ts). */
    panel: PanelState;
    onPanel: (action: PanelAction) => void;
    className?: string;
  }>;

/** Scan rows need a handler only where there is a scan; the Demo passes none. */
const keepSelection = (): void => undefined;

/** A scan's own numbers open before the biomarker catalogue, though its tab comes last. */
const OPENS_FIRST: readonly PanelTab[] = ["parts", "measures", "biomarkers"];

/** The first of these offered with something to show, so a scan without a 3D view opens on its numbers. */
export const defaultPanelTab = (
  offered: readonly PanelTab[],
  counts: Readonly<Record<PanelTab, number>>,
): PanelTab | undefined =>
  OPENS_FIRST.find((tab) => offered.includes(tab) && counts[tab] > 0) ?? offered[0];

/** The person's tab while it is offered; otherwise the default for the rows there are now. */
export const activePanelTab = (
  chosen: PanelTab | null,
  offered: readonly PanelTab[],
  counts: Readonly<Record<PanelTab, number>>,
): PanelTab | undefined =>
  chosen !== null && offered.includes(chosen) ? chosen : defaultPanelTab(offered, counts);

/** A scan's numbers and points in one list, each kind under its own heading. */
const ScanContent = ({
  lists,
  query,
  selectedId,
  onSelect,
  onHover,
}: RowHandlers &
  Readonly<{ lists: ScanLists; query: string; selectedId: string | null }>) => {
  const sections = SCAN_SECTIONS.map((section) => ({
    ...section,
    rows: filterRows(lists[section.key], query),
  })).filter((section) => section.rows.length > 0);
  if (sections.length === 0)
    return (
      <p className="text-muted-foreground px-2.5 py-1 text-xs">
        {SCAN_SECTIONS.every(({ key }) => lists[key].length === 0)
          ? PANEL_EMPTY
          : PANEL_NO_MATCH}
      </p>
    );
  return sections.map(({ key, label, rows }) => (
    <section key={key} aria-label={label} className="mb-3">
      <h3 className="mb-1 px-2.5 text-xs font-medium">{label}</h3>
      {key === "properties" ? (
        <PropertyList rows={rows} />
      ) : (
        <GroupedList
          rows={rows}
          selectedId={selectedId}
          onSelect={onSelect}
          onHover={onHover}
        />
      )}
    </section>
  ));
};

/** With nothing picked and no organs shown, one line says what to do. */
const PartsContent = ({
  parts,
  query,
  onQuery,
}: Readonly<{
  parts: PartsModel;
  query: string;
  onQuery: (query: string) => void;
}>) => {
  const shown = filterRows(parts.rows, query);
  const near =
    shown.length === 0
      ? nearestNames(
          query,
          parts.rows.map((row) => row.label),
        )
      : [];
  if (parts.card === null && parts.rows.length === 0)
    return (
      <p className="text-muted-foreground px-2.5 py-1 text-xs">
        {parts.prompt ?? PANEL_PICK_PROMPT}
      </p>
    );
  return (
    <>
      {parts.card}
      {parts.note ? (
        <p className="text-muted-foreground mb-2 px-2.5 text-xs">{parts.note}</p>
      ) : null}
      {parts.rows.length > 0 && shown.length === 0 ? (
        <p className="text-muted-foreground px-2.5 py-1 text-xs">{PANEL_NO_MATCH}</p>
      ) : null}
      {near.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 px-2.5 py-1">
          <span className="text-muted-foreground text-xs">{PANEL_DID_YOU_MEAN}</span>
          {near.map((name) => (
            <Button
              key={name}
              type="button"
              variant="pill"
              size="sm"
              onClick={(event) => {
                // This button goes once the list fills: the focus moves to the search.
                event.currentTarget
                  .closest(".twin-body-panel")
                  ?.querySelector<HTMLElement>('input[type="search"]')
                  ?.focus();
                onQuery(name);
              }}
            >
              {name}
            </Button>
          ))}
        </div>
      ) : null}
      <GroupedList rows={shown} selectedId={parts.selectedId} onSelect={parts.onSelect} />
    </>
  );
};

/**
 * One panel with tabs: the body's parts, the biomarkers, and the properties,
 * markers and measurements of one scan. Radix `Tabs` give the
 * tablist/tab/tabpanel roles and arrow keys; only the active tab's panel is
 * in the tree. In full screen and in a chat card the tabs and the search stay
 * put and the list under them scrolls; in Your Twin all of it scrolls.
 */
export const BodyPanel = ({
  properties,
  markers,
  measures,
  selectedId,
  onSelect = keepSelection,
  parts,
  biomarkers,
  tabs,
  panel,
  onPanel,
  className,
}: BodyPanelProps) => {
  const { query } = panel;
  const onHover = (id: string | null) => onPanel({ type: "hover", id });
  const lists: ScanLists = {
    properties: propertyRows(properties),
    markers: markerRows(markers),
    measures: measureRows(measures),
  };
  const offered = PANEL_TABS.filter(
    (tab) =>
      (tabs === undefined || tabs.includes(tab.value)) &&
      (tab.value !== "parts" || parts !== undefined) &&
      (tab.value !== "biomarkers" || biomarkers !== undefined),
  );
  const offeredTabs = offered.map((tab) => tab.value);
  const counts = {
    // Never empty: without a pick or a list it says what to do.
    parts: parts === undefined ? 0 : 1,
    measures: lists.properties.length + lists.markers.length + lists.measures.length,
    biomarkers: biomarkers?.rows.length ?? 0,
  };
  const activeTab = activePanelTab(panel.tab, offeredTabs, counts);
  // An open panel is never an empty box: with nothing to show it says what to do.
  if (activeTab === undefined || offeredTabs.every((tab) => counts[tab] === 0)) {
    return (
      <p className={cn("text-muted-foreground px-1.5 py-1 text-xs", className)}>
        {PANEL_PICK_PROMPT}
      </p>
    );
  }
  const tabContent = (tab: PanelTab) => {
    if (tab === "parts")
      return parts ? (
        <PartsContent
          parts={parts}
          query={query}
          onQuery={(next) => onPanel({ type: "query", query: next })}
        />
      ) : null;
    if (tab === "biomarkers")
      return biomarkers ? (
        <BiomarkerList
          model={biomarkers}
          rows={filterRows(biomarkers.rows, query)}
          query={query}
          otherOpen={panel.otherOpen}
          onOther={(open) => onPanel({ type: "other", open })}
        />
      ) : null;
    return (
      <ScanContent
        lists={lists}
        query={query}
        selectedId={selectedId}
        onSelect={onSelect}
        onHover={onHover}
      />
    );
  };
  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => {
        const tab = offeredTabs.find((offeredTab) => offeredTab === value);
        if (tab) onPanel({ type: "tab", tab });
      }}
      className={cn(
        "twin-body-panel border-input min-h-0 gap-2 rounded-md border p-2",
        className,
      )}
      // Keys from the tabs, the search field and the rows all pass through here.
      onKeyDown={(event) => {
        // The part card in the panel has had this Escape already.
        if (event.defaultPrevented) return;
        const emptied = escapeEmptiesSearch(event.key, event.target as Element, query);
        if (emptied) onPanel({ type: "query", query: "" });
        const cleared =
          emptied ||
          (activeTab === "parts" &&
            parts !== undefined &&
            parts.selectedId !== "none" &&
            clearOnEscape(event.key, parts.selectedId, parts.onSelect)) ||
          clearOnEscape(event.key, selectedId, onSelect) ||
          (biomarkers !== undefined &&
            clearOnEscape(event.key, biomarkers.selectedId, biomarkers.onSelect));
        if (!cleared) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <TabsList aria-label={BODY_PANEL_LABEL}>
        {offered.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value} className="px-2 text-xs">
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {activeTab === "parts" && parts?.rows.length === 0 ? null : (
        <Field
          type="search"
          label={PANEL_SEARCH_LABEL}
          placeholder={
            activeTab === "parts" && parts?.systemsOnly
              ? PANEL_SEARCH_SYSTEMS
              : PANEL_SEARCH_HINT[activeTab]
          }
          value={query}
          onChange={(event) => onPanel({ type: "query", query: event.target.value })}
        />
      )}
      {/* Without forceMount only the active tab's panel is in the tree. */}
      {offered.map((tab) => (
        <TabsContent
          key={tab.value}
          value={tab.value}
          className={SCROLL_AREA}
          onMouseLeave={tab.value === "measures" ? () => onHover(null) : undefined}
        >
          {tabContent(tab.value)}
        </TabsContent>
      ))}
    </Tabs>
  );
};
