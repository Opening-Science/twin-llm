"use client";

import { useEffect, useRef, useState } from "react";

import { type ChartDigest, type ChartStorage } from "./your-day-chart-memory";
import {
  panelMemoryKey,
  readPanels,
  savePanels,
  type SavedPanel,
  withoutPanel,
  withPanel,
} from "./your-day-panels";

export type SavedPanels = Readonly<{
  panels: readonly SavedPanel[];
  save: (panel: SavedPanel) => void;
  remove: (name: string) => void;
}>;

/**
 * One subject's saved panels (#944). The key is a hash, so stored panels
 * arrive a moment after the page; a panel saved before then is kept and
 * stored with them. Without storage or Web Crypto, panels last this page view.
 */
export function useSavedPanels({
  subjectRef,
  storage,
  digest,
}: Readonly<{
  subjectRef: string;
  storage: () => ChartStorage | null;
  digest?: ChartDigest;
}>): SavedPanels {
  const [panels, setPanels] = useState<readonly SavedPanel[]>([]);
  const key = useRef<string | null>(null);
  const local = useRef<readonly SavedPanel[]>([]);

  useEffect(() => {
    let live = true;
    key.current = null;
    local.current = [];
    setPanels([]);
    void panelMemoryKey(subjectRef, digest).then((found) => {
      if (!live || found === null) return;
      key.current = found;
      // Panels saved before the key came go first, over stored ones of the same name.
      const merged = local.current.reduceRight<SavedPanel[]>(
        (list, panel) => withPanel(list, panel),
        readPanels(storage(), found),
      );
      if (local.current.length > 0) savePanels(storage(), found, merged);
      local.current = merged;
      setPanels(merged);
    });
    return () => {
      live = false;
    };
  }, [subjectRef, storage, digest]);

  const commit = (next: SavedPanel[]) => {
    local.current = next;
    setPanels(next);
    if (key.current) savePanels(storage(), key.current, next);
  };

  return {
    panels,
    save: (panel) => commit(withPanel(local.current, panel)),
    remove: (name) => commit(withoutPanel(local.current, name)),
  };
}
