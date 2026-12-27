/** The name chat and the Dashboard use, with the whole ref below; the ref alone without one. */
export const SubjectTitle = ({
  name,
  subjectRef,
}: Readonly<{ name: string | null; subjectRef: string }>) =>
  name === null ? (
    <h2 className="mt-4 font-mono text-base break-all">{subjectRef}</h2>
  ) : (
    <>
      <h2 className="font-display mt-4 text-xl">{name}</h2>
      <p className="text-muted-foreground mt-1 font-mono text-xs break-all">
        {subjectRef}
      </p>
    </>
  );
