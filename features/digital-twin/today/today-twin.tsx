"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

import { DEMO_BODY_NOTE } from "../anatomy/demo-copy";
import { demoBodyCredit } from "../kiosk/kiosk-copy";
import { NOTHING_SHOWN, type TwinShown } from "../kiosk/twin-shown";
import { useWebglAvailable } from "../scan-scene";

const KioskTwin = dynamic(
  () => import("../kiosk/kiosk-twin").then((mod) => mod.KioskTwin),
  { ssr: false },
);

/**
 * The picture on Today: the synthetic demo body turning slowly, still with
 * reduced motion and while it is scrolled out of view. It is never a person's
 * scan, and the line under it says so, because a person's own readings may
 * stand around it; the credit beside it is there as NOTICE asks. Both keep
 * their room from the start, so nothing moves when the body arrives. Without
 * WebGL there is no body and no line, and the readings stand on the stage.
 */
export const TodayTwin = () => {
  const webgl = useWebglAvailable();
  const [shown, setShown] = useState<TwinShown>(NOTHING_SHOWN);
  const [inView, setInView] = useState(true);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setInView(entry.isIntersecting);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [webgl]);
  if (!webgl) return null;
  return (
    <>
      <div ref={frame} className="today-hero-twin">
        <KioskTwin bodyOnly paused={!inView} onShown={setShown} />
      </div>
      <p className="today-hero-credit" data-shown={shown.body !== null || undefined}>
        {`${DEMO_BODY_NOTE} ${demoBodyCredit("static")}`}
      </p>
    </>
  );
};
