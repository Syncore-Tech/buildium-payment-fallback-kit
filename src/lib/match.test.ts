import { describe, expect, it } from 'vitest';
import type { QueueItem, RegisterEntry } from '../types';
import { alreadyProcessed, compareQueue, needsBankConfirmation, payeeKey, similarPayee } from './match';

let n = 0;
const queued = (over: Partial<QueueItem> = {}): QueueItem => ({
  id: `q${++n}`, payee: 'Dana Hartwell', amountCents: 245000, amountRaw: '2450.00', date: '2026-12-18',
  reference: '', status: 'Pending', handled: false, ...over,
});
const paid = (over: Partial<RegisterEntry> = {}): RegisterEntry => ({
  id: `r${++n}`, payee: 'Dana Hartwell', kind: 'owner', amountCents: 245000, date: '2026-12-21', method: 'check',
  reference: '', accountLast4: '', status: 'sent', ...over,
});
const verdicts = (q: QueueItem[], r: RegisterEntry[], days = 7) => compareQueue(q, r, days).map((x) => x.verdict);

describe('payee names', () => {
  it('ignores case, punctuation, word order, accents and company suffixes', () => {
    expect(payeeKey('Hart, Dana')).toBe(payeeKey('DANA HART'));
    expect(payeeKey('Acme Plumbing, L.L.C.')).toBe(payeeKey('Acme Plumbing'));
    expect(payeeKey('Héctor Villaseñor')).toBe(payeeKey('Hector Villasenor'));
    expect(payeeKey('A & B Roofing')).toBe(payeeKey('A and B Roofing'));
    expect(payeeKey('Dana Hart')).not.toBe(payeeKey('Dan Hart'));
  });

  it('spots typos, short forms and initials', () => {
    expect(similarPayee('Dan Hartwell', 'Dana Hartwell')).toBe(true);
    expect(similarPayee('Jon Smith', 'John Smith')).toBe(true);
    expect(similarPayee('D. Hartwell', 'Dana Hartwell')).toBe(true);
    expect(similarPayee('Clearbrok Plumbing', 'Clearbrook Plumbing Inc')).toBe(true);
    expect(similarPayee('Dana Hunt', 'Dana Hartwell')).toBe(false);
  });

  it('spots cut-off names but not unrelated ones', () => {
    expect(similarPayee('CEDAR POINT LANDSC', 'Cedar Point Landscaping')).toBe(true);
    expect(similarPayee('Fairlane HVAC Services', 'Tidewater Cleaning Services')).toBe(false);
  });
});

describe('compareQueue', () => {
  it('cancels the same payee and amount inside the window', () => {
    const [r] = compareQueue([queued({ payee: 'HARTWELL, DANA' })], [paid()], 7);
    expect(r.verdict).toBe('cancel');
    expect(r.match?.payee).toBe('Dana Hartwell');
    expect(r.reason).toContain('3 days');
  });

  it('includes the last day of the window and reviews the day after', () => {
    expect(verdicts([queued({ date: '2026-12-14' })], [paid()])).toEqual(['cancel']);
    expect(verdicts([queued({ date: '2026-12-28' })], [paid()])).toEqual(['cancel']);
    expect(verdicts([queued({ date: '2026-12-13' })], [paid()])).toEqual(['review']);
  });

  it('uses each manual payment once', () => {
    const results = compareQueue([queued({ date: '2026-12-15' }), queued({ date: '2026-12-20' })], [paid()], 7);
    // The closer date is the match; the other needs a person.
    expect(results.map((r) => r.verdict)).toEqual(['review', 'cancel']);
    expect(verdicts([queued(), queued()], [paid(), paid()])).toEqual(['cancel', 'cancel']);
  });

  it('clears different amounts and different payees', () => {
    expect(verdicts([queued({ amountCents: 245001 }), queued({ payee: 'Marcus Ilesanmi' })], [paid()])).toEqual(['clear', 'clear']);
  });

  it('asks for review on similar names, missing dates and unreadable amounts', () => {
    expect(verdicts([queued({ payee: 'Dana Hartw' })], [paid()])).toEqual(['review']);
    expect(verdicts([queued({ date: '' })], [paid()])).toEqual(['review']);
    expect(verdicts([queued({ amountCents: null, amountRaw: '?' })], [paid()])).toEqual(['review']);
  });

  it('counts payments in unconfirmed bank files but not void ones', () => {
    expect(verdicts([queued()], [paid({ status: 'prepared' })])).toEqual(['cancel']);
    expect(verdicts([queued()], [paid({ status: 'void' })])).toEqual(['clear']);
  });

  it('marks matches whose bank file is not confirmed', () => {
    const check = (status: RegisterEntry['status']) => compareQueue([queued()], [paid({ status })], 7).map(needsBankConfirmation);
    expect([check('prepared'), check('sent'), check('void')]).toEqual([[true], [false], [false]]);
  });

  it('skips items the processor already cancelled, so they cannot use up a match', () => {
    expect(verdicts([queued({ status: 'Cancelled' }), queued()], [paid()])).toEqual(['inactive', 'cancel']);
  });

  it('does not hide a queued payment whose cancellation is not final', () => {
    for (const status of ['Cancel requested', 'Not cancelled', 'Cancellation failed']) {
      expect(verdicts([queued({ status })], [paid()]), status).toEqual(['cancel']);
    }
    expect(verdicts([queued({ status: 'Voided' })], [paid()])).toEqual(['inactive']);
  });

  it('knows when money already moved', () => {
    expect(alreadyProcessed(queued({ status: 'Settled' }))).toBe(true);
    expect(alreadyProcessed(queued({ status: 'Unsettled' }))).toBe(false);
    for (const status of ['Not processed', 'To be sent', 'Not yet paid']) {
      expect(alreadyProcessed(queued({ status })), status).toBe(false);
    }
  });

  it('explains a review with the closest manual payment', () => {
    const results = compareQueue([queued(), queued()], [paid({ date: '2026-10-01' }), paid()], 7);
    expect(results.map((r) => r.verdict)).toEqual(['cancel', 'review']);
    expect(results[1].reason).toContain('already matches another');
  });
});
