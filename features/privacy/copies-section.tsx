import {
  COPIES_LIMITS,
  COPIES_MAIN_LIMIT,
  type CopiesView,
  type CopyGroup,
} from "./copies-view";

/**
 * Customize · Privacy, "Where your data lives": every copy this app knows
 * of, in three groups (the database, this app's files, beyond its folders),
 * with where each is, what protects it and how much there is. The main limit
 * is in sight; the other limits and the empty tables are folded. Server-rendered. Below 40rem each line
 * becomes a block of label and value pairs (`lab-table-stack`).
 */

const COLUMNS = ["What", "Where", "Protected by", "How much"] as const;

const Group = ({ group }: Readonly<{ group: CopyGroup }>) => (
  <div className="mt-6">
    <h3 id={`copies-${group.id}`} className="text-sm font-medium">
      {group.title}
    </h3>
    <p className="text-muted-foreground mt-1 max-w-2xl text-sm">{group.intro}</p>
    {group.lines.length === 0 ? null : (
      <div className="lab-table-wrap lab-table-fit lab-table-stack mt-3">
        <table className="lab-table" aria-labelledby={`copies-${group.id}`}>
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {group.lines.map((line) => (
              <tr key={line.key}>
                <th scope="row" className="sm:min-w-[11rem]">
                  {line.what}
                  {line.note === null ? null : (
                    <span className="text-muted-foreground block font-normal">
                      {line.note}
                    </span>
                  )}
                </th>
                <td data-label="Where" className="break-words">
                  {line.where}
                </td>
                <td
                  data-label="Protected by"
                  className="[overflow-wrap:normal] sm:min-w-[12rem]"
                >
                  {line.plain ? <span className="font-medium">Plain copy. </span> : null}
                  {line.protection}
                </td>
                <td data-label="How much" className="[overflow-wrap:normal]">
                  {line.amount}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
    {group.remark === null ? null : (
      <p className="text-muted-foreground mt-2 max-w-2xl text-sm break-words">
        {group.remark}
      </p>
    )}
    {group.empty.length === 0 ? null : (
      <details className="setup-disclosure mt-3">
        <summary>Checked and empty ({group.empty.length})</summary>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm break-words">
          {group.empty.join(", ")}
        </p>
      </details>
    )}
  </div>
);

export const CopiesSection = ({ view }: Readonly<{ view: CopiesView }>) => (
  <section aria-labelledby="copies-heading" className="mt-10">
    <h2 id="copies-heading" className="text-lg">
      Where your data lives
    </h2>
    <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
      Every copy TwinLLM knows about, counted when this page loads. {COPIES_MAIN_LIMIT}
    </p>
    <details className="setup-disclosure mt-3">
      <summary>What else this list can&apos;t show</summary>
      <ul className="text-muted-foreground mt-2 flex max-w-2xl list-disc flex-col gap-1 pl-5 text-sm">
        {COPIES_LIMITS.map((limit) => (
          <li key={limit}>{limit}</li>
        ))}
      </ul>
    </details>
    {view.groups.map((group) => (
      <Group key={group.id} group={group} />
    ))}
  </section>
);
