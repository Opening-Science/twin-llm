import { Fragment } from "react";

import type { Help } from "../crisis-check";
import { helpCardLanguage, helpCopies, helpLabels } from "../crisis-help";

/**
 * Where help is, shown in place of an answer when someone may be in danger
 * (docs/crisis-check.md). No setting hides it, and it has no close button and
 * no "Try again". Each row is one link that calls its number on a phone.
 *
 * The rows follow the width of the box they stand in, not of the screen: the
 * same body stands in five places, one of them a narrow Compare column. In a
 * very narrow box, or with very large text, the number stands above its label.
 *
 * Two dangers, in one question or one after the other, can show both helps: the
 * help for an emergency, an overdose or a crisis stands first. A serious sign
 * named with a danger or after it is answered too, in the language of its own
 * question. helpCopies in crisis-help.ts has the order, and points 7 to 9 of
 * docs/crisis-check.md the language of the help.
 */
export const HelpBody = ({ help }: Readonly<{ help: Help }>) => {
  const language = helpCardLanguage(help);
  const labels = helpLabels(language);
  return (
    <div
      role="alert"
      lang={language}
      className="@container flex w-full max-w-[35rem] flex-col gap-3 text-base leading-relaxed"
    >
      {helpCopies(help).map((copy) => (
        <Fragment key={copy.heading ?? "sign"}>
          {copy.heading === null ? null : (
            <p lang={copy.language} className="font-medium">
              {copy.heading}
            </p>
          )}
          {copy.text === "" ? null : <p lang={copy.language}>{copy.text}</p>}
          {copy.lines.length === 0 ? null : (
            <ul lang={copy.language} className="flex flex-col gap-2">
              {copy.lines.map((line) => (
                <li key={line.number}>
                  <a
                    href={`tel:${line.number}`}
                    aria-label={`${helpLabels(copy.language).call(line.number)}, ${line.who}`}
                    className="border-border bg-muted/50 hover:bg-muted focus-visible:outline-ring flex min-h-14 items-center gap-x-2 rounded-md border px-3 py-2 leading-snug focus-visible:outline-2 focus-visible:outline-offset-2 @max-[13.5rem]:flex-col @max-[13.5rem]:items-start @max-[13.5rem]:justify-center"
                  >
                    <span className="w-[2.875rem] shrink-0 text-xl font-medium tabular-nums">
                      {line.number}
                    </span>
                    <span className="min-w-0 wrap-anywhere">{line.who}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Fragment>
      ))}
      <p className="text-muted-foreground text-sm">{labels.swissNumbers}</p>
    </div>
  );
};
