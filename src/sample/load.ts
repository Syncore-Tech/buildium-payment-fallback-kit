import { initialState } from '../config';
import { toPayment, toQueueItem, toTenant } from '../lib/convert';
import { parseCsv } from '../lib/csv';
import { addDays, diffDays } from '../lib/dates';
import { applyMapping, guessMapping, PAYMENT_FIELDS, QUEUE_FIELDS, TENANT_FIELDS, type FieldDef } from '../lib/mapping';
import { importPayments, markPaidByHand } from '../state/changes';
import type { AppState, IsoDate } from '../types';
import tenantsCsv from './failed-tenant-payments.csv?raw';
import paymentsCsv from './payments.csv?raw';
import queueCsv from './processor-queue.csv?raw';

export const SAMPLE_CSV = { payments: paymentsCsv, queue: queueCsv, tenants: tenantsCsv };

/** The day late fees resume in the sample story. Loading moves this to today. */
const SAMPLE_TODAY: IsoDate = '2026-12-24';
const SAMPLE_BANK = '990001106';

function read(csv: string, fields: FieldDef[]) {
  const { headers, rows } = parseCsv(csv);
  return applyMapping(rows, guessMapping(headers, fields));
}

/** Everything here is fictional. It goes through the same import code as real files. */
export function sampleState(today: IsoDate): AppState {
  const shift = diffDays(SAMPLE_TODAY, today);
  const move = (d: IsoDate) => (d ? addDays(d, shift) : '');

  let s: AppState = {
    ...initialState(),
    sample: true,
    settings: {
      ...initialState().settings,
      companyName: 'Maple Ridge Property Co',
      companyId: '9990000001',
      immediateDestination: SAMPLE_BANK,
      immediateDestinationName: 'Sample Community Bank',
      immediateOrigin: '9990000001',
      immediateOriginName: 'Maple Ridge Property Co',
      odfiRouting: SAMPLE_BANK,
      contactPhone: '(555) 010-0142',
      contactEmail: 'office@mapleridge.example',
      bankPhone: '(555) 010-0199',
      bankCutoff: '3:00 PM',
    },
    outage: {
      processor: 'Sample Processor',
      startDate: move('2026-12-17'),
      recoveryDate: move('2026-12-23'),
      lateFeeDate: move('2026-12-24'),
    },
  };
  s = importPayments(s, read(paymentsCsv, PAYMENT_FIELDS).map(toPayment), 'replace', today);
  s = {
    ...s,
    queue: read(queueCsv, QUEUE_FIELDS).map(toQueueItem).map((q) => ({ ...q, date: move(q.date) })),
    tenants: read(tenantsCsv, TENANT_FIELDS).flatMap((r) => {
      const t = toTenant(r);
      return t ? [{ ...t, dueDate: move(t.dueDate) }] : [];
    }),
  };

  const byHand = [
    { payee: 'Priya Raghunath', method: 'check', date: '2026-12-19', reference: 'Check 1181' },
    { payee: 'Samuel Okonjo', method: 'check', date: '2026-12-19', reference: 'Check 1182' },
    { payee: 'Summit Ridge Roofing LLC', method: 'wire', date: '2026-12-21', reference: 'Wire 0077' },
    { payee: 'Cedar Point Landscaping', method: 'transfer', date: '2026-12-21', reference: 'Online transfer' },
  ] as const;
  for (const { payee, method, date, reference } of byHand) {
    const payment = s.payments.find((p) => p.payee === payee);
    if (payment) s = markPaidByHand(s, payment, { method, date: move(date), reference });
  }
  return s;
}
