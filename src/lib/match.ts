import type { QueueItem, RegisterEntry } from '../types';
import { diffDays, isIsoDate } from './dates';

/**
 * Finds queued processor payments that were already paid by hand.
 *
 * cancel:   same payee, same amount, inside the date window. Each manual payment
 *           accounts for one queued payment only.
 * review:   close enough that a person must decide.
 * clear:    nothing paid by hand looks like it.
 * inactive: the processor already cancelled it.
 */
export type Verdict = 'cancel' | 'review' | 'clear' | 'inactive';

export interface QueueResult {
  item: QueueItem;
  verdict: Verdict;
  reason: string;
  match?: RegisterEntry;
}

const SUFFIXES = new Set(['llc', 'inc', 'corp', 'co', 'ltd', 'lp', 'llp', 'company', 'corporation', 'incorporated', 'the']);

function tokens(name: string): string[] {
  const all = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’.]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const core = all.filter((t) => !SUFFIXES.has(t));
  return core.length > 0 ? core : all;
}

/** Same key for "Hart, Dana" and "DANA HART", or "Acme Plumbing, LLC" and "Acme Plumbing". */
export function payeeKey(name: string): string {
  return tokens(name).sort().join(' ');
}

/** True when at most one letter was added, dropped or changed. */
function oneTypoApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  const shorter = Math.min(a.length, b.length);
  let start = 0;
  while (start < shorter && a[start] === b[start]) start++;
  let end = 0;
  while (end < shorter - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return Math.max(a.length, b.length) - start - end <= 1;
}

/** Same word, an initial or short form ("D" or "Dan" for "Dana"), or a one-letter typo. */
function similarWord(a: string, b: string): boolean {
  return a.startsWith(b) || b.startsWith(a) || (Math.min(a.length, b.length) >= 3 && oneTypoApart(a, b));
}

/** Cut-off names ("Cedar Point Landsc") and names where at least half the words look alike. */
export function similarPayee(a: string, b: string): boolean {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.length === 0 || tb.length === 0) return false;
  const [short, long] = [ta.join(''), tb.join('')].sort((x, y) => x.length - y.length);
  if (short.length >= 6 && long.startsWith(short)) return true;
  const left = [...tb];
  let shared = 0;
  for (const t of ta) {
    const exact = left.indexOf(t);
    const at = exact >= 0 ? exact : left.findIndex((other) => similarWord(t, other));
    if (at < 0) continue;
    left.splice(at, 1);
    shared++;
  }
  return shared / (ta.length + tb.length - shared) >= 0.5;
}

/** Only a plain "Cancelled" or "Voided" counts. "Cancel requested" or "Not cancelled" can still pay out. */
const isCancelled = (status: string) => /^(payment\s+)?(cancell?ed|void(ed)?)$/i.test(status.trim());

export function compareQueue(queue: QueueItem[], register: RegisterEntry[], windowDays: number): QueueResult[] {
  const paid = register.filter((r) => r.status !== 'void');
  const active = queue.filter((q) => !isCancelled(q.status));

  const daysApart = (q: QueueItem, r: RegisterEntry) =>
    isIsoDate(q.date) && isIsoDate(r.date) ? Math.abs(diffDays(q.date, r.date)) : null;
  const samePayee = (q: QueueItem, r: RegisterEntry) => {
    const key = payeeKey(q.payee);
    return key !== '' && key === payeeKey(r.payee);
  };

  // Closest dates first, so repeated equal payments pair up in a sensible order.
  const pairs = active
    .flatMap((q) =>
      paid
        .filter((r) => q.amountCents === r.amountCents && samePayee(q, r))
        .map((r) => ({ q, r, days: daysApart(q, r) })),
    )
    .filter((p): p is { q: QueueItem; r: RegisterEntry; days: number } => p.days !== null && p.days <= windowDays)
    .sort((a, b) => a.days - b.days);

  const matched = new Map<string, { r: RegisterEntry; days: number }>();
  const usedManual = new Set<string>();
  for (const { q, r, days } of pairs) {
    if (matched.has(q.id) || usedManual.has(r.id)) continue;
    matched.set(q.id, { r, days });
    usedManual.add(r.id);
  }

  return queue.map((item): QueueResult => {
    if (!active.includes(item)) {
      return { item, verdict: 'inactive', reason: `Processor status is "${item.status}"` };
    }
    const hit = matched.get(item.id);
    if (hit) {
      const gap = hit.days === 0 ? 'on the same date' : `${hit.days} day${hit.days === 1 ? '' : 's'} apart`;
      return { item, verdict: 'cancel', match: hit.r, reason: `Same payee and amount, ${gap}` };
    }
    if (item.amountCents === null) {
      return { item, verdict: 'review', reason: `Amount "${item.amountRaw}" could not be read` };
    }

    const sameAmount = paid.filter((r) => r.amountCents === item.amountCents);
    // The closest date, so the reason describes the most likely match.
    const [same] = sameAmount
      .filter((r) => samePayee(item, r))
      .sort((a, b) => (daysApart(item, a) ?? 0) - (daysApart(item, b) ?? 0));
    if (same) {
      const days = daysApart(item, same);
      const reason =
        days === null
          ? 'Same payee and amount, but the queued payment has no readable date'
          : days > windowDays
            ? `Same payee and amount, but ${days} days apart`
            : 'Same payee and amount, but that manual payment already matches another queued line';
      return { item, verdict: 'review', match: same, reason };
    }
    const similar = sameAmount.find((r) => {
      const days = daysApart(item, r);
      return (days === null || days <= windowDays) && similarPayee(item.payee, r.payee);
    });
    if (similar) {
      return { item, verdict: 'review', match: similar, reason: 'Same amount and a similar name' };
    }
    return { item, verdict: 'clear', reason: 'No manual payment looks like this one' };
  });
}

/** The match is in a bank file nobody has confirmed. Cancelling the queued payment too could leave the payee unpaid. */
export function needsBankConfirmation(r: QueueResult): boolean {
  return r.match?.status === 'prepared';
}

/** Money that has already moved cannot be cancelled, only recovered. */
export function alreadyProcessed(item: QueueItem): boolean {
  // "Not processed" and "To be sent" have not moved yet.
  if (/\b(not|never|to be|will be|being|awaiting|pending)\b/i.test(item.status)) return false;
  return /\b(paid|settled|completed?|processed|sent|cleared|deposited)\b/i.test(item.status);
}
