import { RECAP_COPY as COPY } from "./recap-copy";
import { type ReceiptSheet } from "./recap-model";

/**
 * A card's receipt (#1018, spec §7): its numbers, how they break down, the
 * source and how much of the period it covers. A gap reads "No data"; it is
 * never filled from another day. The text alternative for the card's chart.
 */
export const RecapReceipt = ({
  title,
  receipt,
  headingId,
}: Readonly<{ title: string; receipt: ReceiptSheet; headingId?: string }>) => (
  <div className="recap-receipt">
    <h3 id={headingId} className="recap-receipt-title">
      {COPY.receipt.title(title)}
    </h3>
    <dl className="recap-receipt-rows">
      {receipt.rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
    {receipt.breakdown.length > 0 ? (
      <table className="recap-receipt-table">
        <caption>{receipt.by}</caption>
        <tbody>
          {receipt.breakdown.map((row) => (
            <tr key={row.label} data-gap={row.value === null || undefined}>
              <th scope="row">{row.label}</th>
              <td>{row.value ?? COPY.receipt.noData}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : null}
    <dl className="recap-receipt-rows recap-receipt-meta">
      <div>
        <dt>{COPY.receipt.sourceLabel}</dt>
        <dd>{receipt.source}</dd>
      </div>
      <div>
        <dt>{COPY.receipt.coverageLabel}</dt>
        <dd>{receipt.coverage}</dd>
      </div>
    </dl>
    <p className="recap-fine">{COPY.receipt.gap}</p>
  </div>
);
