import { config } from '../config';
import { uid } from '../lib/id';
import { payeeKey } from '../lib/match';
import { sumCents } from '../lib/money';
import { includeByDefault, registerEntryFor, validatePayments } from '../lib/validate';
import type { AppState, IsoDate, Payment, PayMethod, RegisterEntry, StoredFile } from '../types';

/** State changes that touch money records. Pure, so they can be tested without the UI. */

export function paymentIssues(s: AppState, today: IsoDate) {
  return validatePayments(s.payments, {
    register: s.register,
    // Narrowing the queue comparison must not switch off the "already paid" warning here.
    windowDays: Math.max(s.matchWindowDays, config.matchWindowDays),
    today,
    allowSample: s.sample,
  });
}

export function importPayments(s: AppState, incoming: Payment[], mode: 'replace' | 'append', today: IsoDate): AppState {
  const kept = mode === 'append' ? s.payments : [];
  const next = { ...s, payments: [...kept, ...incoming] };
  const issues = paymentIssues(next, today);
  const isNew = new Set(incoming.map((p) => p.id));
  return {
    ...next,
    payments: next.payments.map((p) => (isNew.has(p.id) ? { ...p, include: includeByDefault(issues.get(p.id) ?? []) } : p)),
  };
}

/** Unticks every open payment, or goes back to the safe selection an import starts with. */
export function tickPayments(s: AppState, which: 'safe' | 'none', today: IsoDate): AppState {
  const issues = paymentIssues(s, today);
  return {
    ...s,
    payments: s.payments.map((p) =>
      registerEntryFor(p, s.register)
        ? p
        : { ...p, include: which === 'safe' && includeByDefault(issues.get(p.id) ?? []) },
    ),
  };
}

function entryFrom(p: Payment, over: Pick<RegisterEntry, 'date' | 'method' | 'status'> & Partial<RegisterEntry>): RegisterEntry {
  return {
    id: uid(),
    payee: p.payee,
    kind: p.kind,
    amountCents: p.amountCents ?? 0,
    reference: p.reference,
    accountLast4: p.account.slice(-4),
    paymentId: p.id,
    ...over,
  };
}

/** Stores a downloaded file and, unless it is a prenote, registers each payment in it. */
export function recordFile(
  s: AppState,
  file: { name: string; content: string; createdOn: IsoDate; effectiveDate: IsoDate; prenote: boolean },
  payments: Payment[],
): AppState {
  const stored: StoredFile = {
    ...file,
    id: uid(),
    count: payments.length,
    totalCents: file.prenote ? 0 : sumCents(payments),
  };
  const entries = file.prenote
    ? []
    : payments.map((p) =>
        entryFrom(p, { date: file.effectiveDate, method: 'nacha', status: 'prepared', fileId: stored.id }),
      );
  return { ...s, files: [stored, ...s.files], register: [...entries, ...s.register] };
}

export function setFileStatus(s: AppState, fileId: string, status: 'sent' | 'void'): AppState {
  return {
    ...s,
    register: s.register.map((r) => (r.fileId === fileId && r.status === 'prepared' ? { ...r, status } : r)),
  };
}

/**
 * Registers a payment typed in on the register page. Listed payments with the same payee
 * and amount are unticked, so they cannot also go out in the next bank file.
 */
export function addManualEntry(
  s: AppState,
  details: Pick<RegisterEntry, 'payee' | 'kind' | 'amountCents' | 'method' | 'date' | 'reference'>,
): AppState {
  const entry: RegisterEntry = { ...details, id: uid(), accountLast4: '', status: 'sent' };
  const isSame = (p: Payment) => p.amountCents === entry.amountCents && payeeKey(p.payee) === payeeKey(entry.payee);
  return {
    ...s,
    register: [entry, ...s.register],
    payments: s.payments.map((p) => (p.include && isSame(p) ? { ...p, include: false } : p)),
  };
}

export function markPaidByHand(
  s: AppState,
  payment: Payment,
  details: { method: PayMethod; date: IsoDate; reference: string },
): AppState {
  const entry = entryFrom(payment, { ...details, reference: details.reference || payment.reference, status: 'sent' });
  return { ...s, register: [entry, ...s.register] };
}
