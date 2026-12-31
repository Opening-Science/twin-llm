import type { HelpKind } from "../crisis-check";
import { HELP_COPY, SWISS_NUMBERS_NOTE } from "../crisis-help";

/**
 * Where help is, shown in place of an answer when someone may be in danger
 * (docs/crisis-check.md). No setting hides it, and it has no close button and
 * no "Try again". Each number is a link that calls it on a phone.
 */
export const HelpBody = ({ kind }: Readonly<{ kind: HelpKind }>) => {
  const copy = HELP_COPY[kind];
  return (
    <div role="alert" className="flex flex-col gap-3 text-[15px] leading-relaxed">
      <p className="text-base font-semibold">{copy.heading}</p>
      <p>{copy.text}</p>
      <ul className="flex flex-col gap-2">
        {copy.lines.map((line) => (
          <li key={line.number} className="flex items-center gap-3">
            <a
              href={`tel:${line.number}`}
              aria-label={`Call ${line.number}, ${line.who}`}
              className="border-border hover:bg-muted focus-visible:outline-ring inline-flex min-h-11 min-w-16 items-center justify-center rounded-md border text-lg font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {line.number}
            </a>
            <span>{line.who}</span>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-sm">{SWISS_NUMBERS_NOTE}</p>
    </div>
  );
};
