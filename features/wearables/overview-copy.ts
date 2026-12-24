import { SOURCE_LABEL, type WearableSource } from "./dashboard-headings";

/**
 * Words of the wearables overview on the Dashboard page, in one place so
 * they are tested and `lint:claims` sees them. They say what is there and
 * how to get more, never what a number means for a person.
 */

/** The page's name, held together so a line never breaks after the dot. */
const CONNECTORS_PAGE = "Customize\u00a0·\u00a0Connectors";

export const OVERVIEW_LINK = {
  href: "/customize/connectors",
  label: "Link a wearable",
} as const;

export const OVERVIEW_PERIOD_LABEL = "Period";

export const OVERVIEW_SOURCE_LABEL = "Wearable";

/**
 * What to do with no wearable linked. Setup details (app keys) stay on
 * Connectors; the Mac app, where no wearable can be linked yet, says so.
 */
export const overviewEmptyText = ({
  anyConfigured,
  appMode = false,
}: Readonly<{ anyConfigured: boolean; appMode?: boolean }>): string =>
  appMode && !anyConfigured
    ? "Linking Oura, WHOOP or Google Health is coming soon to the Mac app. Their daily, weekly and monthly cards will show here."
    : `No wearable is linked yet. Link Oura, WHOOP or Google Health under ${CONNECTORS_PAGE}, and its daily, weekly and monthly cards show here.`;

export const overviewNoSnapshotText = (source: WearableSource): string =>
  `${SOURCE_LABEL[source]} is linked, but nothing is synced yet. Refresh it under ${CONNECTORS_PAGE}.`;
