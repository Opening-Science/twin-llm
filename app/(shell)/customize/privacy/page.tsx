import { AccessSection } from "@/features/privacy/access-section";
import { accessTotalsOf, latestAccessOf } from "@/features/privacy/access-store";
import { accessView } from "@/features/privacy/access-view";
import { CopiesSection } from "@/features/privacy/copies-section";
import { copyFilesOf, tableRowsOf } from "@/features/privacy/copies-store";
import { copiesView } from "@/features/privacy/copies-view";
import { DisclosureSection } from "@/features/privacy/disclosure-section";
import { ledgerView } from "@/features/privacy/disclosure-view";
import { PrivacyScreen } from "@/features/privacy/privacy-screen";
import { privacyView } from "@/features/privacy/privacy-view";
import { lockedScreen } from "@/features/vault/page-gate";
import { resolveActorId } from "@/infrastructure/auth-actor";
import { findAppUserId } from "@/infrastructure/current-user";
import { dataMode } from "@/infrastructure/data-mode";
import {
  ledgerEntriesOf,
  ledgerEntriesWithRefs,
} from "@/infrastructure/disclosure-ledger-runtime";
import { listLearningConsentEntries } from "@/infrastructure/learning-consent-store";

/** Events listed with their references; totals cover every event. */
const LATEST_EVENTS = 100;

/**
 * Customize · Privacy: consent to learn from personal data, per use (#145),
 * where the person's data lives, who read it (from the audit chain), and what
 * left this computer (#140).
 */
export default async function CustomizePrivacyPage() {
  const locked = await lockedScreen();
  if (locked) return locked;
  const mode = dataMode();
  const actor = await resolveActorId();
  const appUserId = actor === null ? null : await findAppUserId(actor);
  const userId = mode === "personal" ? appUserId : null;
  const entries = userId === null ? [] : await listLearningConsentEntries(userId);
  const [all, latest, accessTotals, accessLatest] =
    actor === null
      ? [[], [], [], []]
      : await Promise.all([
          ledgerEntriesOf(actor),
          ledgerEntriesWithRefs(actor, LATEST_EVENTS),
          accessTotalsOf(actor),
          latestAccessOf(actor, LATEST_EVENTS),
        ]);
  const [tables, files] = await Promise.all([
    actor === null ? null : appUserId === null ? [] : tableRowsOf(appUserId),
    copyFilesOf({ userId: appUserId, actor }),
  ]);
  return (
    <>
      <PrivacyScreen
        mode={mode}
        signedIn={actor !== null}
        views={privacyView(entries, new Date())}
      />
      <CopiesSection
        view={copiesView({ mode, signedIn: actor !== null, tables, files })}
      />
      <AccessSection view={accessView(accessTotals, accessLatest)} />
      <DisclosureSection view={ledgerView(all, latest)} />
    </>
  );
}
