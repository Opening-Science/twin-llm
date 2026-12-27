import { CC_BY_SA_4, NERVE_ATTRIBUTION } from "@/packages/anatomy/nerves";

import { type AnatomyLoad } from "./anatomy-state";
import { hasPeripheralNerves } from "./peripheral-nerves";

/** The nerves' own credit and licence, shown only while the loaded atlas has them. */
export const NerveCredit = ({
  load,
  className = "text-muted-foreground mt-1 text-caption leading-relaxed",
}: Readonly<{ load: AnatomyLoad; className?: string }>) =>
  hasPeripheralNerves(load) ? (
    <p className={className}>
      {NERVE_ATTRIBUTION}{" "}
      <a href={CC_BY_SA_4} target="_blank" rel="noreferrer" className="underline">
        CC BY-SA 4.0
      </a>
    </p>
  ) : null;
