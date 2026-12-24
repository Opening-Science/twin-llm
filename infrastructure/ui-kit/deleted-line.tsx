"use client";

import { type ReactNode, useEffect, useRef } from "react";

import { focusIfFree } from "./focus-free";

/**
 * "Note deleted." where the item was. It takes focus when it appears if
 * focus went with the Undo button, so it is not lost; focus anywhere else
 * (typing in another note) stays where it is.
 */
export const DeletedLine = ({
  as: Tag = "p",
  className,
  children,
}: Readonly<{ as?: "p" | "li"; className?: string; children: ReactNode }>) => {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => focusIfFree((Tag === "li" ? item : paragraph).current), [Tag]);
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
