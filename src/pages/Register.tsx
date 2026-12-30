import { useState } from 'react';
import { downloadCsv } from '../browser';
import { ManualForm, METHOD_LABELS } from '../components/ManualForm';
import { Empty, PageHead, Stat } from '../components/ui';
import { formatDate, localIso } from '../lib/dates';
import { centsToInput, formatCents, sumCents } from '../lib/money';
import { addManualEntry } from '../state/changes';
import { update, useAppState } from '../state/store';
import type { RegisterEntry, RegisterStatus } from '../types';

const STATUS: Record<RegisterStatus, string> = {
  prepared: 'In a file, not confirmed',
  sent: 'Sent',
  void: 'Void',
};

export function Register() {
  const { register } = useAppState();
  const [adding, setAdding] = useState(false);
  const active = register.filter((r) => r.status !== 'void');
  const rows = [...register].sort((a, b) => b.date.localeCompare(a.date));

  const setStatus = (id: string, status: RegisterStatus) =>
    update((s) => ({ ...s, register: s.register.map((r) => (r.id === id ? { ...r, status } : r)) }));

  const voidEntry = (r: RegisterEntry) => {
    const inFile = r.fileId
      ? ' This does not take it out of the bank file: if the bank has the file, ask them to delete the entry.'
      : '';
    if (window.confirm(`Void ${formatCents(r.amountCents)} to ${r.payee}? Only do this if the money was not sent.${inFile}`)) {
      setStatus(r.id, 'void');
    }
  };

  const exportCsv = () =>
    downloadCsv(`manual-payments-${localIso()}.csv`, [
      ['Date', 'Payee', 'Type', 'Amount', 'Method', 'Reference', 'Account last 4', 'Status'],
      ...rows.map((r) => [
        r.date,
        r.payee,
        r.kind,
        centsToInput(r.amountCents),
        METHOD_LABELS[r.method],
        r.reference,
        r.accountLast4,
        STATUS[r.status],
      ]),
    ]);

  return (
    <>
      <PageHead title="Manual payments register">
        Every payment made outside the processor. The double-payment check is only as good as this list.
      </PageHead>
      {adding && (
        <ManualForm
          onSave={(d) => {
            update((s) => addManualEntry(s, d));
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      <dl className="stats">
        <Stat label="Payments" value={active.length} />
        <Stat label="Total" value={formatCents(sumCents(active))} />
        <Stat label="Not confirmed by bank" value={register.filter((r) => r.status === 'prepared').length} />
      </dl>
      <div className="row">
        <button type="button" className="btn primary" onClick={() => setAdding(true)}>
          Record a payment
        </button>
        <button type="button" className="btn" disabled={register.length === 0} onClick={exportCsv}>
          Export CSV
        </button>
      </div>
      {rows.length === 0 ? (
        <Empty>Nothing recorded yet. Payments from bank files appear here when you download the file.</Empty>
      ) : (
        <table className="cards">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Payee</th>
              <th scope="col">Method</th>
              <th scope="col" className="num">
                Amount
              </th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.status === 'void' ? 'muted' : undefined}>
                <td data-label="Date">{formatDate(r.date)}</td>
                <td data-label="Payee">
                  <strong>{r.payee}</strong>
                  {r.accountLast4 && <span className="sub">Account ••{r.accountLast4}</span>}
                </td>
                <td data-label="Method">
                  {METHOD_LABELS[r.method]}
                  {r.reference && <span className="sub">{r.reference}</span>}
                </td>
                <td data-label="Amount" className="num">
                  {formatCents(r.amountCents)}
                </td>
                <td data-label="Status">{STATUS[r.status]}</td>
                <td className="actions">
                  {r.status === 'prepared' && (
                    <button
                      type="button"
                      className="btn small"
                      aria-label={`Mark ${r.payee} as sent`}
                      onClick={() => setStatus(r.id, 'sent')}
                    >
                      Mark sent
                    </button>
                  )}
                  {r.status !== 'void' && (
                    <button type="button" className="btn small" aria-label={`Void ${r.payee}`} onClick={() => voidEntry(r)}>
                      Void
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
