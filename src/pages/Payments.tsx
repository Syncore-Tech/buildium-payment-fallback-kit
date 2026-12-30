import { useState } from 'react';
import { CsvImport } from '../components/CsvImport';
import { ManualForm } from '../components/ManualForm';
import { PaymentForm } from '../components/PaymentForm';
import { Check, Empty, Issues, Notice, PageHead, Stat } from '../components/ui';
import { secFor, selectPayments } from '../lib/batches';
import { toPayment } from '../lib/convert';
import { formatDate, localIso } from '../lib/dates';
import { PAYMENT_FIELDS } from '../lib/mapping';
import { formatCents, sumCents } from '../lib/money';
import { hasErrors, registerEntryFor, validatePayments } from '../lib/validate';
import { SAMPLE_CSV } from '../sample/load';
import { importPayments, markPaidByHand, paymentIssues, tickPayments } from '../state/changes';
import { getState, update, useAppState } from '../state/store';
import type { Payment } from '../types';

type Filter = 'all' | 'problems' | 'ready' | 'recorded';
type Panel = { mode: 'edit' | 'add' | 'hand'; payment: Payment } | null;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'problems', label: 'Flagged' },
  { value: 'ready', label: 'Ready' },
  { value: 'recorded', label: 'Already recorded' },
];

export function Payments() {
  const s = useAppState();
  const today = localIso();
  const [filter, setFilter] = useState<Filter>('all');
  const [panel, setPanel] = useState<Panel>(null);

  const issues = paymentIssues(s, today);
  const selection = selectPayments(s.payments, issues, s.register);
  const flagged = s.payments.filter((p) => !registerEntryFor(p, s.register) && (issues.get(p.id) ?? []).length > 0);
  const shown = { all: s.payments, problems: flagged, ready: selection.ready, recorded: selection.recorded }[filter];

  const checkFields = (p: Payment) =>
    validatePayments([p], { register: [], windowDays: 0, today, allowSample: s.sample }).get(p.id) ?? [];
  const change = (id: string, patch: Partial<Payment>) =>
    update((st) => ({ ...st, payments: st.payments.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));

  const save = (saved: Payment) => {
    update((st) => ({
      ...st,
      payments:
        panel?.mode === 'add' ? [...st.payments, saved] : st.payments.map((p) => (p.id === saved.id ? saved : p)),
    }));
    // A row that was unticked because of errors is ticked once they are fixed.
    const wasBroken = panel?.mode === 'edit' && hasErrors(issues.get(saved.id));
    const now = paymentIssues(getState(), today).get(saved.id) ?? [];
    if (wasBroken && now.length === 0) change(saved.id, { include: true });
    setPanel(null);
  };

  const remove = (p: Payment) => {
    if (!window.confirm(`Remove ${p.payee || 'this payment'} from the list? This does not cancel anything at your bank.`)) return;
    update((st) => ({ ...st, payments: st.payments.filter((x) => x.id !== p.id) }));
    setPanel(null);
  };

  return (
    <>
      <PageHead title="Payments">
        Import owner draws and vendor bills, then fix what is flagged. Only ticked rows without errors go in the bank file.
      </PageHead>

      {panel && panel.mode !== 'hand' && (
        <PaymentForm
          key={panel.payment.id}
          title={panel.mode === 'add' ? 'Add a payment' : `Edit ${panel.payment.payee || 'payment'}`}
          payment={panel.payment}
          check={panel.mode === 'edit' ? checkFields : undefined}
          onSave={save}
          onCancel={() => setPanel(null)}
          onRemove={panel.mode === 'edit' ? () => remove(panel.payment) : undefined}
        />
      )}
      {panel?.mode === 'hand' && (
        <ManualForm
          key={panel.payment.id}
          fixed={{ payee: panel.payment.payee, amountCents: panel.payment.amountCents ?? 0 }}
          onSave={(d) => {
            update((st) => markPaidByHand(st, panel.payment, d));
            setPanel(null);
          }}
          onCancel={() => setPanel(null)}
        />
      )}

      <section className="panel">
        <h2>Import a CSV</h2>
        <p>
          Column names vary by report, so you match them in the next step. If your export leaves out bank account
          numbers, add them to the CSV from your own secure records. Format routing and account columns as text, or a
          spreadsheet will drop leading zeros.
        </p>
        <CsvImport
          fields={PAYMENT_FIELDS}
          sampleName="sample-payments.csv"
          sampleCsv={SAMPLE_CSV.payments}
          hasExisting={s.payments.length > 0}
          onImport={(rows, mode) => {
            update((st) => importPayments(st, rows.map(toPayment), mode, today));
            setFilter('all');
            return `Imported ${rows.length} payments. Check the flagged rows below.`;
          }}
        />
      </section>

      {s.payments.length === 0 ? (
        <Empty>No payments yet. Import a CSV or add one by hand.</Empty>
      ) : (
        <>
          <dl className="stats">
            <Stat label="Ready for the bank file" value={selection.ready.length} />
            <Stat label="Total ready" value={formatCents(sumCents(selection.ready))} />
            <Stat label="Flagged" value={flagged.length} tone={flagged.length ? 'warn' : undefined} />
            <Stat label="Already recorded" value={selection.recorded.length} />
          </dl>
          {selection.blocked.length > 0 && (
            <Notice tone="warn">{selection.blocked.length} ticked rows have errors and will be left out of the bank file.</Notice>
          )}
        </>
      )}
      <div className="row between">
        <div className="tabs" role="group" aria-label="Filter payments">
          {FILTERS.map((f) => (
            <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn" onClick={() => setPanel({ mode: 'add', payment: toPayment({}) })}>
          Add payment
        </button>
      </div>
      {selection.recorded.length < s.payments.length && (
        <div className="row">
          <button type="button" className="btn" onClick={() => update((st) => tickPayments(st, 'safe', today))}>
            Tick all safe rows
          </button>
          <button type="button" className="btn" onClick={() => update((st) => tickPayments(st, 'none', today))}>
            Untick all
          </button>
          <span className="hint">For a small test file, untick all, then tick one or two payments.</span>
        </div>
      )}

      {s.payments.length > 0 && shown.length === 0 && <Empty>No payments match this filter.</Empty>}
      {shown.length > 0 && (
        <table className="cards">
          <thead>
            <tr>
              <th scope="col">Pay</th>
              <th scope="col">Payee</th>
              <th scope="col">Bank account</th>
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
            {shown.map((p) => {
              const entry = registerEntryFor(p, s.register);
              const rowIssues = issues.get(p.id) ?? [];
              const name = p.payee || 'unnamed payee';
              return (
                <tr key={p.id} className={entry ? 'muted' : undefined}>
                  <td data-label="Pay">
                    <Check
                      hideLabel
                      disabled={!!entry}
                      checked={p.include && !entry}
                      onChange={(include) => change(p.id, { include })}
                    >
                      Include {name}
                    </Check>
                  </td>
                  <td data-label="Payee">
                    <strong>{p.payee || 'No name'}</strong>
                    <span className="sub">
                      {p.kind ? `${p.kind === 'owner' ? 'Owner' : 'Vendor'}, ${secFor(p, s.settings)}` : 'Type missing'}
                      {p.reference && ` · ${p.reference}`}
                    </span>
                  </td>
                  <td data-label="Bank account">
                    <span className="mono">{p.routing || 'No routing'}</span>
                    <span className="sub">
                      {p.accountType || 'type missing'} {p.account ? `••${p.account.slice(-4)}` : 'no account'}
                    </span>
                  </td>
                  <td data-label="Amount" className="num">
                    {p.amountCents === null ? p.amountRaw || 'Missing' : formatCents(p.amountCents)}
                  </td>
                  <td data-label="Status">
                    {entry ? (
                      <span>In register, {formatDate(entry.date)}</span>
                    ) : rowIssues.length ? (
                      <Issues issues={rowIssues} />
                    ) : (
                      <span className="good">No problems found</span>
                    )}
                  </td>
                  <td className="actions">
                    {!entry && (
                      <>
                        <button
                          type="button"
                          className="btn small"
                          aria-label={`Edit ${name}`}
                          onClick={() => setPanel({ mode: 'edit', payment: p })}
                        >
                          Edit
                        </button>
                        {(p.amountCents ?? 0) > 0 && p.payee && (
                          <button
                            type="button"
                            className="btn small"
                            aria-label={`Record ${name} as paid by hand`}
                            onClick={() => setPanel({ mode: 'hand', payment: p })}
                          >
                            Paid by hand
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
