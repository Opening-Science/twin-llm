import type { HelpKind } from "../crisis-check";
import { HELP_COPY, SWISS_NUMBERS_NOTE } from "../crisis-help";

/**
 * Where help is, shown in place of an answer when someone may be in danger
 * (docs/crisis-check.md). No setting hides it, and it has no close button and
 * no "Try again". Each row is one link that calls its number on a phone.
 *
 * The rows follow the width of the box they stand in, not of the screen: the
 * same body stands in five places, one of them a narrow Compare column. In a
 * very narrow box, or with very large text, the number stands above its label.
 */
export const HelpBody = ({ kind }: Readonly<{ kind: HelpKind }>) => {
  const copy = HELP_COPY[kind];
  return (
    <div
      role="alert"
      className="@container flex w-full max-w-[35rem] flex-col gap-3 text-base leading-relaxed"
    >
      <p className="font-medium">{copy.heading}</p>
      <p>{copy.text}</p>
      <ul className="flex flex-col gap-2">
        {copy.lines.map((line) => (
          <li key={line.number}>
            <a
              href={`tel:${line.number}`}
              aria-label={`Call ${line.number}, ${line.who}`}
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
      <p className="text-muted-foreground text-sm">{SWISS_NUMBERS_NOTE}</p>
    </div>
  );
};
