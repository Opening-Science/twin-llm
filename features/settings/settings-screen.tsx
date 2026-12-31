"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { FeatureGroups } from "@/infrastructure/feature-groups";
import { featureSave, withFeature } from "@/infrastructure/feature-switch-view";
import type { FeatureId } from "@/infrastructure/feature-switches";
import { Card } from "@/infrastructure/ui-kit/card";
import { StatusBadge } from "@/infrastructure/ui-kit/status-badge";

import {
  changedFromDefault,
  featureFacts,
  FEATURES_INTRO,
  type SettingRow,
  type SettingsFacts,
  settingsFeatureGroups,
  settingsSections,
  type SettingsState,
} from "./settings-view";

/**
 * Settings (#507, #1257): the feature switches in their groups, then the
 * choices that have no switch here. A switch saves at once through the action
 * its store already had, and goes back with a sentence when the save is
 * refused. A switch toward the riskier way (personal data or a lookup on)
 * asks first, in words, and saves only on "Turn on".
 */

export type SaveResult = Readonly<{ ok: true }> | Readonly<{ ok: false; error: string }>;

export type SettingsActions = Readonly<{
  saveNotes: (on: boolean) => Promise<SaveResult>;
  saveSources: (input: Readonly<{ disabled: string[] }>) => Promise<SaveResult>;
  saveLive: (input: Readonly<{ enabled: string[] }>) => Promise<SaveResult>;
  saveChoice: (input: Readonly<{ id: FeatureId; on: boolean }>) => Promise<SaveResult>;
}>;

const save = (
  actions: SettingsActions,
  id: FeatureId,
  on: boolean,
  next: SettingsState,
): Promise<SaveResult> => {
  switch (featureSave(id)) {
    case "twin-notes":
      return actions.saveNotes(!next.twinNotesOff);
    case "knowledge-sources":
      return actions.saveSources({ disabled: [...next.disabledSources] });
    case "live-sources":
      return actions.saveLive({ enabled: [...next.liveSources] });
    case "choices":
      return actions.saveChoice({ id, on });
  }
};

export const SettingsScreen = ({
  facts,
  initialState,
  actions,
}: Readonly<{
  facts: SettingsFacts;
  initialState: SettingsState;
  actions: SettingsActions;
}>) => {
  const [state, setState] = useState(initialState);
  const [errors, setErrors] = useState<Readonly<Partial<Record<FeatureId, string>>>>({});
  const [pending, startTransition] = useTransition();
  const groups = settingsFeatureGroups(facts, state);
  const sections = settingsSections(facts);
  const changed = changedFromDefault(groups, sections);

  const onToggle = (id: FeatureId, on: boolean) => {
    const previous = state;
    const next = withFeature(state, id, on, featureFacts(facts));
    setState(next);
    setErrors((current) => ({ ...current, [id]: "" }));
    startTransition(async () => {
      const result = await save(actions, id, on, next);
      if (!result.ok) {
        setState(previous);
        setErrors((current) => ({ ...current, [id]: result.error }));
      }
    });
  };

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="settings-heading">
        <h2 id="settings-heading" className="text-lg">
          Settings
        </h2>
        <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
          What TwinLLM keeps on this machine and what it may read or send, in one place.
          Each choice starts at its safe default for this server&rsquo;s data mode, and
          nothing here can be set looser than that mode allows. Every change is saved for
          you and written to the audit chain.
        </p>
        <p className="mt-3 text-sm" aria-live="polite">
          {changed === 0
            ? "Every choice this server allows is at its safe default."
            : `${String(changed)} ${changed === 1 ? "choice differs" : "choices differ"} from the safe default.`}
        </p>
      </section>
      <section aria-labelledby="settings-features">
        <h3 id="settings-features" className="text-base font-medium">
          Your features
        </h3>
        <p className="text-muted-foreground mt-1 max-w-2xl text-sm">{FEATURES_INTRO}</p>
        <div className="mt-3">
          <FeatureGroups
            groups={groups}
            busy={pending}
            errors={errors}
            showChanged
            onToggle={onToggle}
          />
        </div>
      </section>
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`settings-${section.id}`}>
          <h3 id={`settings-${section.id}`} className="text-base font-medium">
            {section.title}
          </h3>
          <p className="text-muted-foreground mt-1 max-w-2xl text-sm">{section.intro}</p>
          <Card padding="sm" className="mt-3">
            <ul className="divide-border divide-y">
              {section.rows.map((row) => (
                <SettingItem key={row.key} row={row} />
              ))}
            </ul>
          </Card>
        </section>
      ))}
    </div>
  );
};

const SettingItem = ({ row }: Readonly<{ row: SettingRow }>) => {
  const { control } = row;
  return (
    <li className="flex flex-col gap-2 px-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-2">
      <div className="min-w-0">
        <p className="text-sm font-medium">{row.title}</p>
        <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">{row.does}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="metric">Safe default: {row.safeDefault}</span>
          {row.isDefault ? (
            <StatusBadge tone="ok">Default</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">Changed</StatusBadge>
          )}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end sm:text-right">
        <span className="text-sm">{control.value}</span>
        {control.kind === "link" ? (
          <Link
            href={control.href}
            className="text-muted-foreground hover:text-foreground text-xs underline underline-offset-2"
          >
            {control.label}
          </Link>
        ) : null}
      </div>
    </li>
  );
};
