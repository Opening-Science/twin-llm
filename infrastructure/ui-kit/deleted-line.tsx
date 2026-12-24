"use client";

import { type ReactNode, useEffect, useRef } from "react";

/**
 * "Note deleted." where the item was. It takes focus when it appears, so
 * keyboard focus is not lost with the button that went away.
 */
export const DeletedLine = ({
  as: Tag = "p",
  className,
  children,
}: Readonly<{ as?: "p" | "li"; className?: string; children: ReactNode }>) => {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => (Tag === "li" ? item : paragraph).current?.focus(), [Tag]);
  return Tag === "li" ? (
    <li ref={item} role="status" tabIndex={-1} className={className}>
      {children}
    </li>
  ) : (
    <p ref={paragraph} role="status" tabIndex={-1} className={className}>
      {children}
    </p>
  );
};
