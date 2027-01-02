"use client";

import { useFrame, useThree } from "@react-three/fiber";
import Link from "next/link";
import {
  type CSSProperties,
  type RefObject,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Vector3 } from "three";

import { cn } from "@/infrastructure/ui";
import { Button } from "@/infrastructure/ui-kit/button";
import { type OrganStatus } from "@/packages/biomarkers/organ-map";

import { isScrollBox } from "../anatomy/take-apart-reveal";
import {
  CT_REFERENCE_LINK_MISSING,
  LAYER_LABEL,
  SYSTEM_LABEL,
} from "../anatomy/anatomy-copy";
import { PanelRowButton } from "../body-panel";
import { organStatusLine } from "../biomarkers/biomarker-copy";
import { BiomarkerDetail } from "../biomarkers/biomarker-detail";
import { type BiomarkerRow, DEMO_RESTING_ROW_ID } from "../biomarkers/biomarker-rows";
import { type AnchorStore, cardPlacement } from "./card-anchor";
import {
  BODY_CARD_NOTE,
  BODY_CARD_TITLE,
  CARD_ATLAS_NOTE,
  CLOSE_CARD,
  LINKED_BIOMARKERS,
  NO_LINKED_BIOMARKERS,
  OPEN_PART_PAGE,
} from "./environment-copy";
import { type Picked } from "./pick-part";

/**
 * Inside the canvas: projects the picked point every drawn frame into the
 * anchor store. Nothing draws just for this; it follows the camera only on
 * frames something else asked for.
 */
export const ProjectAnchor = ({
  point,
  store,
}: Readonly<{ point: Picked["point"] | null; store: AnchorStore }>) => {
  const invalidate = useThree((state) => state.invalidate);
  const world = useMemo(() => (point ? new Vector3(...point) : null), [point]);
  // A new pick needs one frame to be placed, even when nothing else changed.
  useEffect(() => {
    if (!world) store.set(null);
    invalidate();
  }, [world, store, invalidate]);
  useFrame(({ camera, size }) => {
    if (!world) return;
    // A walk moves the camera this frame; without this the dot trails a frame behind.
    camera.updateMatrixWorld();
    const ndc = world.clone().project(camera);
    store.set({
      x: ((ndc.x + 1) / 2) * size.width,
      y: ((1 - ndc.y) / 2) * size.height,
      width: size.width,
      height: size.height,
      behind: ndc.z > 1,
    });
  });
  return null;
};

type CardProps = Readonly<{
  picked: Picked;
  /** Biomarker rows whose own highlight lights this part. */
  linked: readonly BiomarkerRow[];
  /** This organ's marker furthest from its published range, when the map has one. */
  organ: OrganStatus | null;
  selectedId: string | null;
  /** null when the selected row is clicked again, as in the Biomarkers tab. */
  onSelectRow: (id: string | null) => void;
  onClose: () => void;
  /** The Organs view is on, so the body outline need not point to it. */
  organsOn?: boolean;
  /** The picked part's own page (`organ-page.ts`), where it has one. */
  pageHref?: string | null;
}>;

export type PickCardProps = CardProps & Readonly<{ store: AnchorStore }>;

/** The lines under the title: system, layer and the ontology id, when there is one. */
export const cardFacts = (picked: Picked): readonly string[] => {
  const { target } = picked;
  if (target.kind !== "part") return [];
  return [
    SYSTEM_LABEL[target.system],
    LAYER_LABEL[target.layer],
    ...(target.ontologyId ? [target.ontologyId] : []),
  ];
};

/** What a picked part is, where it comes from, and the biomarkers linked to it. */
const CardBox = ({
  picked,
  linked,
  organ,
  selectedId,
  onSelectRow,
  onClose,
  organsOn = false,
  pageHref = null,
  cardRef,
  className,
  style,
  listClassName,
}: CardProps &
  Readonly<{
    cardRef: RefObject<HTMLElement | null>;
    className?: string;
    style?: CSSProperties;
    listClassName?: string;
  }>) => {
  const titleId = useId();
  // Escape closes the card first; the environment's own Escape skips a handled key.
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };
    card.addEventListener("keydown", onKey);
    return () => card.removeEventListener("keydown", onKey);
  }, [cardRef, onClose]);
  const part = picked.target.kind === "part" ? picked.target : null;
  const facts = cardFacts(picked);
  return (
    <section
      ref={cardRef}
      role="group"
      aria-labelledby={titleId}
      className={cn("twin-pick-card", className)}
      style={style}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 id={titleId} aria-live="polite" className="text-sm font-medium">
          {part ? part.label : BODY_CARD_TITLE}
        </h3>
        <Button size="sm" variant="ghost" aria-label={CLOSE_CARD} onClick={onClose}>
          ×
        </Button>
      </div>
      {facts.length > 0 ? (
        <p className="text-muted-foreground text-xs">{facts.join(" · ")}</p>
      ) : null}
      {part || !organsOn ? (
        <p className="text-muted-foreground text-caption leading-snug">
          {part ? CARD_ATLAS_NOTE : BODY_CARD_NOTE}
        </p>
      ) : null}
      {picked.ctMissing ? (
        <p className="text-xs leading-snug">{CT_REFERENCE_LINK_MISSING}</p>
      ) : null}
      {part && pageHref ? (
        <p className="text-xs">
          <Link href={pageHref} className="underline underline-offset-2">
            {OPEN_PART_PAGE(part.label)}
          </Link>
        </p>
      ) : null}
      {part ? (
        <>
          {organ ? <p className="text-xs">{organStatusLine(organ)}</p> : null}
          <h4 className="mt-1 text-xs font-medium">{LINKED_BIOMARKERS}</h4>
          {linked.length === 0 ? (
            <p className="text-muted-foreground text-xs">{NO_LINKED_BIOMARKERS}</p>
          ) : (
            <ul className={listClassName}>
              {linked.map((row) => (
                <li key={row.id}>
                  <PanelRowButton
                    row={row}
                    selected={row.id === selectedId}
                    onSelect={onSelectRow}
                    // The one row that is not the picked person's says whose it is (#1317).
                    detail={
                      row.id === DEMO_RESTING_ROW_ID ? (
                        <BiomarkerDetail row={row} notes={[]} />
                      ) : undefined
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
};

/** The dot on the picked point, over the 3D view. */
export const PickDot = ({ store }: Readonly<{ store: AnchorStore }>) => {
  const anchor = useSyncExternalStore(store.subscribe, store.get, () => null);
  return anchor && !anchor.behind ? (
    <span
      aria-hidden="true"
      className="twin-pick-dot"
      style={{ left: anchor.x, top: anchor.y }}
    />
  ) : null;
};

/** Picks already brought into view: the card mounts again with its tab, the page stays put. */
const revealedPicks = new WeakSet<object>();

/** The panel's tabs come to the top: of its own scroll box, or of the page where it has none. */
const revealPanel = (panel: HTMLElement) => {
  const box = panel.closest<HTMLElement>(".twin-workspace-controls");
  if (!box || !isScrollBox(box)) {
    panel.scrollIntoView({ block: "start" });
    return;
  }
  // Only the box: `scrollIntoView` would move the page beside the picture as well.
  const margin = parseFloat(getComputedStyle(panel).scrollMarginTop) || 0;
  box.scrollTop +=
    panel.getBoundingClientRect().top - box.getBoundingClientRect().top - margin;
};

/**
 * Inline, the picked part's card is in the side panel's Parts tab, so it never
 * covers the picture. On the body page (`reveal`) a new pick is brought into
 * view, as on a phone the panel is under the pinned picture.
 */
const PanelPartCard = ({
  reveal,
  ...props
}: CardProps & Readonly<{ reveal: boolean }>) => {
  const cardRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // From the tabs down, so nothing above the card is cut in half.
    const panel = cardRef.current?.closest<HTMLElement>(".twin-body-panel");
    if (!reveal || !panel || revealedPicks.has(props.picked)) return;
    revealedPicks.add(props.picked);
    revealPanel(panel);
  }, [props.picked, reveal]);
  return <CardBox {...props} cardRef={cardRef} className="twin-pick-card-panel" />;
};

/**
 * In full screen the card sits beside the picked point. Below 640 px it docks
 * at the bottom (globals.css). It is rendered beside the 3D view, not inside
 * its `role="application"`, so screen readers read it as text.
 */
export const PickCard = ({ store, ...card }: PickCardProps) => {
  const cardRef = useRef<HTMLElement | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const anchor = useSyncExternalStore(store.subscribe, store.get, () => null);
  const place = cardPlacement(anchor, cardHeight);

  // The real height, so a tall card near the bottom edge is placed whole.
  useEffect(() => {
    const node = cardRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setCardHeight(entry.borderBoxSize[0]?.blockSize ?? node.offsetHeight);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <PickDot store={store} />
      <CardBox
        {...card}
        cardRef={cardRef}
        style={{ left: place.left, top: place.top }}
        listClassName="max-h-48 overflow-y-auto overscroll-contain"
      />
    </>
  );
};

/** The picked part's card: beside the point given a store (full screen), else in the panel. */
export const PartCard = ({
  store,
  reveal,
  ...card
}: CardProps & Readonly<{ store: AnchorStore | null; reveal: boolean }>) =>
  store ? (
    <PickCard {...card} store={store} />
  ) : (
    <PanelPartCard {...card} reveal={reveal} />
  );
