import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { isAppMode } from "@/infrastructure/env";

/**
 * The Lab is the website's only: the Mac app's server answers it not found
 * (docs/mac-app.md). The proxy refuses `/lab` first; this is the second guard.
 */
export default function LabLayout({ children }: Readonly<{ children: ReactNode }>) {
  if (isAppMode()) notFound();
  return children;
}
