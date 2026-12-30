import { useState } from 'react';
import { copyText, downloadCsv } from '../browser';
import { CsvImport } from '../components/CsvImport';
import { METHOD_LABELS } from '../components/ManualForm';
import { Check, Empty, Notice, PageHead, Stat } from '../components/ui';
import { toQueueItem } from '../lib/convert';
import { formatDate, localIso } from '../lib/dates';
import { QUEUE_FIELDS } from '../lib/mapping';
import { alreadyProcessed, compareQueue, needsBankConfirmation, type QueueResult } from '../lib/match';
import { centsToInput, formatCents, sumCents } from '../lib/money';
import { SAMPLE_CSV } from '../sample/load';
import { update, useAppState } from '../state/store';

export function DoubleCheck() {
  const s = useAppState();
  const [copied, setCopied] = useState('');
  const results = compareQueue(s.queue, s.register, s.matchWindowDays);
  const of = (verdict: QueueResult['verdict']) => results.filter((r) => r.verdict === verdict);
  const cancel = of('cancel');
  const review = of('review');
  const clear = of('clear');
  const inactive = of('inactive');
  const open = cancel.filter((r) => !r.item.handled);
  const openReview = review.filter((r) => !r.item.handled);
  const unconfirmed = open.filter(needsBankConfirmation);

  const exportList = () =>
    downloadCsv(`cancel-list-${localIso()}.csv`, [
      ['Action', 'Transaction ID', 'Payee', 'Amount', 'Queued date', 'Queue status', 'Paid by hand on', 'Method', 'Manual payment status', 'Reason'],
      ...[...cancel, ...review].map((r) => [
        r.verdict === 'review' ? 'Review' : alreadyProcessed(r.item) ? 'Recover' : 'Cancel',
        r.item.reference,
        r.item.payee,
        r.item.amountCents === null ? r.item.amountRaw : centsToInput(r.item.amountCents),
        r.item.date,
        r.item.status,
        r.match?.date ?? '',
        r.match ? METHOD_LABELS[r.match.method] : '',
        r.match ? (needsBankConfirmation(r) ? 'Not confirmed by bank' : 'Sent') : '',
        r.reason,
      ]),
    ]);

  const copyList = async () => {
    const text = open
      .map((r) => [r.item.reference, r.item.payee, formatCents(r.item.amountCents ?? 0), formatDate(r.item.date)].filter(Boolean).join(', '))
      .join('\n');
    setCopied((await copyText(text)) ? 'Copied.' : 'Your browser blocked copying. Export the CSV instead.');
  };

  return (
    <>
      <PageHead title="Double-payment check">
        When the processor is back, export its queue before anything is released and compare it with your register.
      </PageHead>
      {s.register.every((r) => r.status === 'void') && (
        <Notice tone="warn">
          Your register is empty, so nothing can match. <a href="#/register">Record manual payments</a> first.
        </Notice>
      )}
      <section className="panel">
        <h2>Import the processor queue</h2>
        <CsvImport
          fields={QUEUE_FIELDS}
          sampleName="sample-processor-queue.csv"
          sampleCsv={SAMPLE_CSV.queue}
          hasExisting={s.queue.length > 0}
          onImport={(rows, mode) => {
            const items = rows.map(toQueueItem);
            update((st) => ({ ...st, queue: mode === 'append' ? [...st.queue, ...items] : items }));
            return `Compared ${rows.length} queued payments with your register.`;
          }}
        />
        <label className="inline-field">
          Match payments up to
          <input
            type="number"
            min={0}
            max={90}
            value={s.matchWindowDays}
            onChange={(e) => {
              const days = Math.min(90, Math.max(0, Math.trunc(Number(e.target.value) || 0)));
              update((st) => ({ ...st, matchWindowDays: days }));
            }}
          />
          days apart
        </label>
      </section>

      {s.queue.length === 0 ? (
        <Empty>No queue imported yet.</Empty>
      ) : (
        <>
          <dl className="stats">
            <Stat label="Still to cancel" value={open.length} tone={open.length ? 'error' : undefined} />
            <Stat label="Amount at risk" value={formatCents(sumCents(open.map((r) => r.item)))} />
            <Stat label="To review" value={openReview.length} tone={openReview.length ? 'warn' : undefined} />
            <Stat label="No match" value={clear.length} />
          </dl>
          {cancel.length + review.length > 0 && (
            <div className="row">
              <button type="button" className="btn" onClick={exportList}>
                Export cancel and review list
              </button>
              <button type="button" className="btn" disabled={open.length === 0} onClick={() => void copyList()}>
                Copy payments still to cancel
              </button>
              <span role="status">{copied}</span>
            </div>
          )}
          <section>
            <h2>Cancel these</h2>
            {cancel.length === 0 ? (
              <Empty>No queued payment matches a manual payment.</Empty>
            ) : (
              <>
                <p>These are in your register as paid by hand. Cancel each one in the processor, then tick it here.</p>
                {unconfirmed.length > 0 && (
                  <Notice tone="warn">
                    <strong>
                      {unconfirmed.length} of these {unconfirmed.length === 1 ? 'is' : 'are'} in a bank file you have not
                      confirmed.
                    </strong>{' '}
                    Check that your bank accepted the file before you cancel, or the payee may not be paid at all.{' '}
                    <a href="#/bank-file">Update the file status</a>
                  </Notice>
                )}
                <ResultTable results={cancel} tick />
              </>
            )}
          </section>
          {review.length > 0 && (
            <section>
              <h2>Review these</h2>
              <p>They look like a manual payment but do not match exactly. Decide for each one before you release it.</p>
              <ResultTable results={review} tick />
            </section>
          )}
          <details>
            <summary>No match found ({clear.length})</summary>
            <p>Nothing in the register looks like these. A payment you forgot to record would also appear here.</p>
            <ResultTable results={clear} />
          </details>
          {inactive.length > 0 && (
            <details>
              <summary>Already cancelled by the processor ({inactive.length})</summary>
              <ResultTable results={inactive} />
            </details>
          )}
        </>
      )}
    </>
  );
}

function ResultTable({ results, tick }: { results: QueueResult[]; tick?: boolean }) {
  const setHandled = (id: string, handled: boolean) =>
    update((s) => ({ ...s, queue: s.queue.map((q) => (q.id === id ? { ...q, handled } : q)) }));

  return (
    <table className="cards">
      <thead>
        <tr>
          {tick && <th scope="col">Done</th>}
          <th scope="col">Queued payment</th>
          <th scope="col" className="num">
            Amount
          </th>
          <th scope="col">Paid by hand</th>
          <th scope="col">Why</th>
        </tr>
      </thead>
      <tbody>
        {results.map(({ item, match, reason, verdict }) => (
          <tr key={item.id} className={tick && item.handled ? 'muted' : undefined}>
            {tick && (
              <td data-label="Done">
                <Check hideLabel checked={item.handled} onChange={(v) => setHandled(item.id, v)}>
                  {item.payee} is dealt with
                </Check>
              </td>
            )}
            <td data-label="Queued payment">
              <strong>{item.payee || 'No name'}</strong>
              <span className="sub">
                {[item.reference, formatDate(item.date) || 'no date', item.status].filter(Boolean).join(' · ')}
              </span>
            </td>
            <td data-label="Amount" className="num">
              {item.amountCents === null ? item.amountRaw || 'Missing' : formatCents(item.amountCents)}
            </td>
            <td data-label="Paid by hand">
              {match ? (
                <>
                  {METHOD_LABELS[match.method]}, {formatDate(match.date)}
                  <span className="sub">
                    {match.payee}
                    {match.reference && ` · ${match.reference}`}
                  </span>
                  {match.status === 'prepared' && <span className="sub strong">Not confirmed by your bank</span>}
                </>
              ) : (
                'None'
              )}
            </td>
            <td data-label="Why">
              {reason}
              {verdict === 'cancel' && alreadyProcessed(item) && (
                <span className="sub strong">Already processed. Ask the processor for a reversal or the payee for a refund.</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
