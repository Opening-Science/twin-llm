"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { demoBodyCredit } from "../kiosk/kiosk-copy";
import { NOTHING_SHOWN, type TwinShown } from "../kiosk/twin-shown";

const KioskTwin = dynamic(
  () => import("../kiosk/kiosk-twin").then((mod) => mod.KioskTwin),
  { ssr: false },
);

/**
 * The picture on Today: the synthetic demo body turning slowly, still with
 * reduced motion. It is never a person's scan. Its credit shows while the
 * body does, as NOTICE asks.
 */
export const TodayTwin = () => {
  const [shown, setShown] = useState<TwinShown>(NOTHING_SHOWN);
  return (
    <>
      <div className="today-hero-twin">
        <KioskTwin bodyOnly onShown={setShown} />
      </div>
      {shown.body === null ? null : (
        <p className="text-muted-foreground text-caption absolute inset-x-6 bottom-3">
          {demoBodyCredit(shown.body)}
        </p>
      )}
    </>
  );
};
