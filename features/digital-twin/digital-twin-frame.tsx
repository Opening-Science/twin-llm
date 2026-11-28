import { type ReactNode } from "react";

import { DigitalTwinNav } from "./digital-twin-tabs";
import { PAGE_TITLE } from "./twin-page-copy";

/** `aside` is a quiet link on the header line, so it never adds a row of its own. */
export const DigitalTwinFrame = ({
  children,
  extraWide = false,
  aside,
}: Readonly<{ children: ReactNode; extraWide?: boolean; aside?: ReactNode }>) => (
  <div className={extraWide ? "page-extra-wide" : "page-wide"}>
    <header className="twin-header">
      <h1 className="text-display">{PAGE_TITLE}</h1>
      <DigitalTwinNav />
      {aside}
    </header>
    {children}
  </div>
);

export const DigitalTwinPlaceholder = ({ title }: Readonly<{ title: string }>) => (
  <section className="surface mt-6 px-4 py-5">
    <h2 className="font-display text-2xl tracking-tight">{title}</h2>
    <p className="text-muted-foreground mt-2 text-sm">This view is not yet available.</p>
  </section>
);
