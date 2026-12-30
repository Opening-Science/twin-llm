"use client";

import Link from "next/link";

import { FeatureGroups } from "@/infrastructure/feature-groups";
import {
  featureGroupViews,
  type FeatureViewFacts,
  offInLocalOnly,
  HIDDEN_FEATURES_NOTE,
  usableFeatureGroups,
  withFeature,
} from "@/infrastructure/feature-switch-view";
import type { FeatureStores } from "@/infrastructure/feature-switches";
import { LIVE_SOURCES_LOCAL_ONLY_NOTE } from "@/infrastructure/live-sources";
import { cn } from "@/infrastructure/ui";
import { buttonClassName } from "@/infrastructure/ui-kit/button";
import { StatusBadge, type StatusTone } from "@/infrastructure/ui-kit/status-badge";

import { type ConnectGroup, connectOffers, type ConnectState } from "./connect-rows";
import {
  dataModeSentence,
  HOW_TO_SWITCH,
  PROVIDER_NAME,
  RESIDENCY_TONE_LABEL,
  residencyChoice,
  type ResidencyConfig,
  residencyRows,
  type ResidencyTone,
} from "./data-residency";
import { ChoiceOption, LaterNote } from "./onboarding-parts";
import {
  DATA_CHOICES,
  type DataChoiceId,
  type OnboardingAnswers,
  type RoleId,
  ROLES,
} from "./onboarding-steps";

/**
 * The body of each onboarding step. The card, the dots and the buttons live in
 * `OnboardingFlow`; these only render one question and report changes up.
 */

export const PurposeStep = ({
  answers,
  dataModeNote,
  demo,
  onToggleRole,
  onDataChoice,
}: {
  readonly answers: OnboardingAnswers;
  readonly dataModeNote: string;
  /** Whether synthetic people are loaded to explore (#477). */
  readonly demo: boolean;
  readonly onToggleRole: (role: RoleId) => void;
  readonly onDataChoice: (choice: DataChoiceId) => void;
}) => (
  <div className="flex flex-col gap-6">
    <fieldset>
      <legend className="text-eyebrow mb-2">I&rsquo;m here as</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {ROLES.map((role) => (
          <ChoiceOption
            key={role.id}
            type="checkbox"
            name="role"
            checked={answers.roles.includes(role.id)}
            onChange={() => onToggleRole(role.id)}
            label={role.label}
            hint={role.hint}
          />
        ))}
      </div>
    </fieldset>
    <fieldset>
      <legend className="text-eyebrow mb-2">Start with</legend>
      <div className="grid gap-2">
        {DATA_CHOICES.filter((choice) => demo || choice.id !== "demo").map((choice) => (
          <ChoiceOption
            key={choice.id}
            type="radio"
            name="data-choice"
            checked={answers.dataChoice === choice.id}
            onChange={() => onDataChoice(choice.id)}
            label={choice.label}
            hint={choice.hint}
          />
        ))}
      </div>
    </fieldset>
    <LaterNote>This tailors the starter questions at the end. {dataModeNote}</LaterNote>
  </div>
);

const CONNECT_TONE: Readonly<Record<ConnectState, StatusTone>> = {
  linked: "ok",
  on: "ok",
  ready: "neutral",
  "not-set-up": "off",
};

export const ConnectStep = ({
  groups: all,
}: {
  readonly groups: readonly ConnectGroup[];
}) => {
  const { groups, linked } = connectOffers(all);
  return (
    <div className="flex flex-col gap-5">
      {linked.length > 0 ? (
        <p className="text-muted-foreground text-sm">
          Already linked: {linked.join(", ")}.
        </p>
      ) : null}
      {groups.map((group) => (
        <section key={group.label} aria-label={group.label}>
          <h2 className="text-eyebrow mb-2">{group.label}</h2>
          <ul className="border-border divide-border divide-y rounded-lg border">
            {group.rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
                    {row.name}
                    <StatusBadge tone={CONNECT_TONE[row.state]}>
                      {row.stateLabel}
                    </StatusBadge>
                  </p>
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {row.purpose}
                  </p>
                </div>
                {row.action &&
                  (row.action.external ? (
                    <a href={row.action.href} className={buttonClassName({ size: "sm" })}>
                      {row.action.label}
                    </a>
                  ) : (
                    <Link
                      href={row.action.href}
                      className={buttonClassName({ size: "sm" })}
                    >
                      {row.action.label}
                    </Link>
                  ))}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <LaterNote>
        Linking opens the vendor&rsquo;s sign-in and returns to Connectors; come back here
        from Get started in the sidebar. Change anytime on the{" "}
        <Link href="/customize/connectors" className="underline underline-offset-2">
          Connectors
        </Link>{" "}
        page.
      </LaterNote>
    </div>
  );
};

/**
 * "Choose your features": the feature switches in their groups, the same
 * rows and words as Settings, from the one list. Only what this machine can
 * use is listed; what it cannot is one quiet line (plans/ecosystem.md, "Hide
 * what isn't here"). The choices are kept with the other answers and saved
 * on every move.
 */
export const FeaturesStep = ({
  stores,
  facts,
  onChange,
}: {
  readonly stores: FeatureStores;
  readonly facts: FeatureViewFacts;
  readonly onChange: (next: FeatureStores) => void;
}) => {
  const all = featureGroupViews(stores, facts);
  const { groups } = usableFeatureGroups(all);
  const missing = all
    .flatMap((group) => group.rows)
    .filter((row) => row.unavailable !== null);
  const notSetUp = missing.some((row) => !offInLocalOnly(row));
  const online = groups.find((group) => group.id === "online")?.rows ?? [];
  const statistics = online.some((row) => row.id === "usage-statistics");
  return (
    <div>
      <FeatureGroups
        groups={groups}
        onToggle={(id, on) => onChange(withFeature(stores, id, on, facts))}
      />
      {notSetUp ? (
        <p className="text-muted-foreground mt-2 text-xs">{HIDDEN_FEATURES_NOTE}</p>
      ) : null}
      {facts.limits.localOnly ? (
        <p className="text-muted-foreground mt-2 text-xs">{LOOKUPS_OFF_HERE}</p>
      ) : null}
      <LaterNote>
        A feature that is off is left out of every chat answer.{" "}
        {online.length > 0
          ? "Every lookup under \u201cGoes online\u201d stays off until you turn it on. "
          : null}
        {statistics ? "Usage statistics start on. " : null}
        The Anchor reference intervals on the Digital Twin page are not a chat feature, so
        they have no switch. Change anytime in Settings, or from Get started in the
        sidebar.
      </LaterNote>
    </div>
  );
};

/** One sentence for every lookup when this server sends nothing out. */
export const LOOKUPS_OFF_HERE = `Online lookups are ${LIVE_SOURCES_LOCAL_ONLY_NOTE.charAt(0).toLowerCase()}${LIVE_SOURCES_LOCAL_ONLY_NOTE.slice(1)}`;

const RESIDENCY_BADGE: Readonly<Record<ResidencyTone, StatusTone>> = {
  stays: "ok",
  download: "neutral",
  leaves: "neutral",
  off: "off",
};

const ResidencyOption = ({
  title,
  body,
  current,
}: {
  readonly title: string;
  readonly body: string;
  readonly current: boolean;
}) => (
  <li
    className={cn(
      "rounded-lg border px-3 py-2.5",
      current ? "border-primary bg-muted" : "border-border",
    )}
  >
    <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
      {title}
      {current ? (
        <StatusBadge tone="ok">In use</StatusBadge>
      ) : (
        <StatusBadge tone="off">Not in use</StatusBadge>
      )}
    </p>
    <p className="text-muted-foreground text-xs leading-relaxed">{body}</p>
  </li>
);

export const ResidencyStep = ({ config }: { readonly config: ResidencyConfig }) => {
  const choice = residencyChoice(config);
  return (
    <div className="flex flex-col gap-5">
      <ul className="grid gap-2 sm:grid-cols-2">
        <ResidencyOption
          title="Local only"
          body="Models, embeddings and storage on this machine. Cloud services are refused at startup."
          current={choice === "local-only"}
        />
        <ResidencyOption
          title="Our own cloud models"
          body="Open models we run on an Exoscale instance in Switzerland."
          current={choice === "own-cloud"}
        />
      </ul>
      {choice === "other" && (
        <p className="text-sm">
          In use: <span className="font-medium">{PROVIDER_NAME[config.provider]}</span>
        </p>
      )}
      <section aria-label="What leaves this machine">
        <h2 className="text-eyebrow mb-2">What leaves this machine</h2>
        <ul className="border-border divide-border divide-y rounded-lg border">
          {residencyRows(config).map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm">{row.label}</p>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  {row.where}
                </p>
              </div>
              <StatusBadge tone={RESIDENCY_BADGE[row.tone]} className="mt-0.5">
                {RESIDENCY_TONE_LABEL[row.tone]}
              </StatusBadge>
            </li>
          ))}
        </ul>
      </section>
      <LaterNote>
        {HOW_TO_SWITCH} {dataModeSentence(config.dataMode)}
      </LaterNote>
    </div>
  );
};
