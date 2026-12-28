"use client";

import Link from "next/link";
import {
  createContext,
  Fragment,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { subjectHref } from "@/features/data-explorer/data-paths";
import { loadCohortPeople } from "@/features/digital-twin/biomarkers/cohort-client";
import { type DecorateText, RichText } from "@/infrastructure/rich-text";
import { NewTabNote } from "@/infrastructure/ui-kit/new-tab-note";

import type { ChatSettings, ToolCard, TurnState } from "./conversation";
import {
  cardSubject,
  type LinkedPeople,
  type LinkedPerson,
  NO_PEOPLE,
  peopleByRef,
  peopleOf,
  shortRef,
  splitPeople,
  unnamedSubject,
  withoutCodeAroundRefs,
} from "./person-links";

/**
 * The link an answer shows where it names a synthetic person: "Synthetic
 * person 3 · 080b06", to that person's page. It carries no value of theirs.
 */

type PersonLinks = Readonly<{ people: LinkedPeople; newTab: boolean }>;

const PersonLinksContext = createContext<PersonLinks>({
  people: NO_PEOPLE,
  newTab: false,
});

/** Whether to read the list: a synthetic chat with an answer, a call or a view about a person. */
export const wantsPeople = (
  dataMode: ChatSettings["dataMode"],
  turns: readonly TurnState[],
): boolean =>
  dataMode === "synthetic" &&
  turns.some((turn) =>
    turn.answers.some(
      (answer) =>
        (answer.personRefs?.length ?? 0) > 0 ||
        (answer.tools ?? []).some((card) => cardSubject(card) !== null) ||
        (answer.views ?? []).some((view) => view.spec.subject !== null),
    ),
  );

/**
 * Reads the list of synthetic people once an answer or a view is about one, and
 * never in personal mode. Until it arrives, or when it cannot be read, a ref stays text.
 */
export const PersonLinksProvider = ({
  dataMode,
  turns,
  incognito,
  children,
}: Readonly<{
  dataMode: ChatSettings["dataMode"];
  turns: readonly TurnState[];
  /** An incognito chat is gone once left, so its links open a new tab. */
  incognito: boolean;
  children: ReactNode;
}>) => {
  const [people, setPeople] = useState<LinkedPeople>(NO_PEOPLE);
  const synthetic = dataMode === "synthetic";
  const wanted = wantsPeople(dataMode, turns);
  useEffect(() => {
    if (!wanted) return undefined;
    let current = true;
    void loadCohortPeople().then((list) => {
      if (current && list !== null) setPeople(peopleByRef(list));
    });
    return () => {
      current = false;
    };
  }, [wanted]);
  const value = useMemo(
    () => ({ people: synthetic ? people : NO_PEOPLE, newTab: incognito }),
    [synthetic, people, incognito],
  );
  return (
    <PersonLinksContext.Provider value={value}>{children}</PersonLinksContext.Provider>
  );
};

/** The person a view is about, by the name the answer's links use; null until known. */
export const usePerson = (ref: string | null): LinkedPerson | null => {
  const { people } = useContext(PersonLinksContext);
  return ref === null ? null : (people.get(ref.toLowerCase()) ?? null);
};

/** With the list given, for tests. */
export const PersonLinksValue = PersonLinksContext.Provider;

const PersonLink = ({
  person,
  newTab,
}: Readonly<{ person: LinkedPerson; newTab: boolean }>) => (
  <Link
    href={subjectHref(person.ref)}
    title={person.ref}
    // A long list of people would otherwise fetch every page ahead of a click.
    prefetch={false}
    {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    className="border-input hover:bg-muted text-foreground text-caption inline-flex items-baseline gap-1 rounded-full border px-2 py-0.5 font-medium whitespace-nowrap transition-colors"
  >
    {person.label}
    <span className="text-muted-foreground font-mono font-normal">
      · {shortRef(person.ref)}
    </span>
    {newTab ? <NewTabNote /> : null}
  </Link>
);

/**
 * Above an answer whose calls asked about one person its text never names:
 * "About Synthetic person 3 · 080b06", so there is always a way to their
 * page. Nothing when the text links them itself, or the list does not know them.
 */
export const AboutPerson = ({
  tools,
  text,
  refs,
}: Readonly<{
  tools: readonly ToolCard[];
  /** The reply as shown, without its reasoning. */
  text: string;
  refs: readonly string[] | undefined;
}>) => {
  const { people, newTab } = useContext(PersonLinksContext);
  const subject = unnamedSubject(tools, text, refs);
  const person = subject === null ? undefined : people.get(subject);
  return person === undefined ? null : (
    <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
      About <PersonLink person={person} newTab={newTab} />
    </p>
  );
};

/** What a call read about a person, as a way to their page: "528 rows". */
export const PersonPageLink = ({
  personRef,
  title,
  children,
}: Readonly<{ personRef: string; title?: string; children: ReactNode }>) => {
  const { people, newTab } = useContext(PersonLinksContext);
  const person = people.get(personRef.toLowerCase());
  return person === undefined ? (
    children
  ) : (
    <Link
      href={subjectHref(person.ref)}
      title={title ?? `${person.label}'s page`}
      prefetch={false}
      {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="hover:text-foreground underline underline-offset-2"
    >
      {children}
      {newTab ? <NewTabNote /> : null}
    </Link>
  );
};

/**
 * The person a step's call asked about, in its card: their name as a plain
 * link that wraps with the card's other facts (the answer's pill does not fit
 * a phone's card), or the ref as the call gave it for someone the list does
 * not know.
 */
export const PersonArg = ({ personRef }: Readonly<{ personRef: string }>) => {
  const person = usePerson(personRef);
  return person === null ? (
    personRef
  ) : (
    <PersonPageLink personRef={personRef} title={person.ref}>
      {person.label} <span className="font-mono">· {shortRef(person.ref)}</span>
    </PersonPageLink>
  );
};

/**
 * An answer's text, prepared for its people, and a `decorate` that draws them;
 * `rest` draws the text between them.
 */
export const usePersonText = (
  text: string,
  refs: readonly string[] | undefined,
): Readonly<{ text: string; withPeople: (rest: DecorateText) => DecorateText }> => {
  const { people, newTab } = useContext(PersonLinksContext);
  return useMemo(() => {
    const named = peopleOf(refs, people);
    return {
      text: withoutCodeAroundRefs(text, named),
      withPeople: (rest) => (run, key) =>
        splitPeople(run, named).flatMap((piece, index): ReactNode[] => {
          const pieceKey = `${key}-p${String(index)}`;
          return piece.kind === "text"
            ? rest(piece.text, pieceKey)
            : [<PersonLink key={pieceKey} person={piece.person} newTab={newTab} />];
        }),
    };
  }, [text, refs, people, newTab]);
};

const plainText: DecorateText = (run, key) => [<Fragment key={key}>{run}</Fragment>];

/** Answer prose with its people linked and nothing else, as the reasoning shows. */
export const PersonText = ({
  text,
  refs,
  className,
}: Readonly<{
  text: string;
  refs: readonly string[] | undefined;
  className?: string;
}>) => {
  const prepared = usePersonText(text, refs);
  return (
    <RichText
      text={prepared.text}
      decorate={prepared.withPeople(plainText)}
      {...(className === undefined ? {} : { className })}
    />
  );
};
