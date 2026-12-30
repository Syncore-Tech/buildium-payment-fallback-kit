import { describe, expect, it } from 'vitest';
import { config, initialState } from '../config';
import { buildBatches, nachaOptions, nextFileIdModifier, secFor, selectPayments } from '../lib/batches';
import { passesAbaChecksum } from '../lib/aba';
import { compareQueue } from '../lib/match';
import { sumCents } from '../lib/money';
import { generateNacha } from '../lib/nacha';
import { checkNacha } from '../lib/nachaCheck';
import { accountProblem, validateSettings } from '../lib/validate';
import { fillTemplate, templateValues } from '../lib/templates';
import { toPayment, toTenant } from '../lib/convert';
import { sampleState } from '../sample/load';
import { addManualEntry, importPayments, paymentIssues, recordFile, setFileStatus, tickPayments } from './changes';

const today = '2026-12-31';
const row = (over = {}) => ({
  payee: 'Dana Hartwell', kind: 'Owner', routing: '021000021', account: '123456789', accountType: 'Checking',
  amount: '100.00', reference: '', ...over,
});
const issuesOf = (over: object) => {
  const s = importPayments(initialState(), [toPayment(row(over))], 'replace', today);
  return (paymentIssues(s, today).get(s.payments[0].id) ?? []).map((i) => i.message).join('; ');
};

describe('payment validation', () => {
  it('passes a good row', () => expect(issuesOf({})).toBe(''));

  it('flags each bad field', () => {
    expect(issuesOf({ amount: '0.00' })).toContain('zero');
    expect(issuesOf({ amount: '-5' })).toContain('negative');
    expect(issuesOf({ amount: 'n/a' })).toContain('could not be read');
    expect(issuesOf({ routing: '021000022' })).toContain('checksum');
    expect(issuesOf({ account: '' })).toContain('missing');
    expect(issuesOf({ kind: '?' })).toContain('owner or vendor');
    expect(issuesOf({ accountType: '' })).toContain('checking or savings');
    expect(accountProblem('1.23457E+11')).toContain('spreadsheet rounded');
    expect(accountProblem('1'.repeat(18))).toContain('17');
  });

  it('selects the first of a duplicate pair and leaves the repeat out', () => {
    const s = importPayments(initialState(), [toPayment(row()), toPayment(row({ payee: 'HARTWELL, DANA' }))], 'replace', today);
    expect(s.payments.map((p) => p.include)).toEqual([true, false]);
    expect([...paymentIssues(s, today).values()].every((i) => i[0].message.includes('duplicate'))).toBe(true);
  });

  it('flags a different payee with the same account and amount', () => {
    const s = importPayments(initialState(), [toPayment(row()), toPayment(row({ payee: 'Someone Else' }))], 'replace', today);
    expect(s.payments[1].include).toBe(false);
  });

  it('does not reselect a payment when the same CSV is imported again after paying', () => {
    let s = importPayments(initialState(), [toPayment(row())], 'replace', today);
    s = recordFile(s, { name: 'f', content: 'x', createdOn: today, effectiveDate: '2027-01-04', prenote: false }, s.payments);
    s = importPayments(s, [toPayment(row())], 'replace', today);
    expect(s.payments[0].include).toBe(false);
    expect(paymentIssues(s, today).get(s.payments[0].id)?.[0].code).toBe('already-paid');
  });
});

describe('ticking payments in bulk', () => {
  it('unticks everything, then ticks only rows without errors, repeats or earlier payments', () => {
    const s = sampleState(today);
    const ready = (state: typeof s) => selectPayments(state.payments, paymentIssues(state, today), state.register).ready.length;
    const none = tickPayments(s, 'none', today);
    expect(ready(none)).toBe(0);
    expect(tickPayments(none, 'safe', today).payments).toEqual(s.payments);
  });
});

describe('tenant rows', () => {
  it('accepts a late fee without a failed payment, and refuses rows with nothing owed', () => {
    expect(toTenant({ tenant: 'Ann', lateFee: '75' })).toMatchObject({ amountCents: 0, lateFeeCents: 7500 });
    expect(toTenant({ tenant: 'Ann', amount: '', lateFee: '' })).toBeNull();
    expect(toTenant({ tenant: 'Ann', amount: '0.00' })).toBeNull();
    expect(toTenant({ tenant: 'Ann', amount: '?', lateFee: '75' })).toBeNull();
  });
});

describe('payments typed into the register', () => {
  it('still warns about a paid payee when the queue window is set to 0 days', () => {
    let s = { ...importPayments(initialState(), [toPayment(row())], 'replace', today), matchWindowDays: 0 };
    s = addManualEntry(s, {
      payee: 'Dana Hartwell', kind: 'owner', amountCents: 10000, method: 'check', date: '2026-12-28', reference: '',
    });
    expect(paymentIssues(s, today).get(s.payments[0].id)?.map((i) => i.code)).toEqual(['already-paid']);
  });

  it('unticks the listed payment so it is not paid again', () => {
    const s = importPayments(initialState(), [toPayment(row()), toPayment(row({ amount: '55.00' }))], 'replace', today);
    const after = addManualEntry(s, {
      payee: 'HARTWELL, DANA', kind: 'owner', amountCents: 10000, method: 'check', date: today, reference: '1181',
    });
    expect(after.payments.map((p) => p.include)).toEqual([false, true]);
    expect(after.register).toHaveLength(1);
  });
});

describe('batches and settings', () => {
  it('warns about a same-day effective date', () => {
    const [issue] = validateSettings({ ...sampleState(today).settings, effectiveDate: today }, today, true);
    expect(issue.severity).toBe('warning');
    expect(issue.message).toContain('Same-day');
  });

  it('gives businesses CCD, people PPD, and respects an override', () => {
    const s = config.settings;
    expect(secFor(toPayment(row()), s)).toBe('PPD');
    expect(secFor(toPayment(row({ payee: 'Juniper Lane LLC' })), s)).toBe('CCD');
    expect(secFor(toPayment(row({ kind: 'vendor' })), s)).toBe('CCD');
    expect(secFor({ ...toPayment(row({ payee: 'Juniper Lane LLC' })), sec: 'PPD' }, s)).toBe('PPD');
  });

  it('reports missing settings and past dates', () => {
    const empty = validateSettings(config.settings, today, false).map((i) => i.field);
    expect(empty).toEqual(expect.arrayContaining(['companyName', 'companyId', 'odfiRouting', 'immediateOrigin']));
    const past = validateSettings({ ...sampleState(today).settings, effectiveDate: '2026-12-30' }, today, true);
    expect(past.map((i) => i.message)).toEqual(['Effective date is in the past']);
  });
});

describe('sample data, end to end', () => {
  const s = sampleState(today);
  const pick = (state: typeof s) => selectPayments(state.payments, paymentIssues(state, today), state.register);

  it('has 25 owners and 10 vendors with labelled routing numbers', () => {
    const names = (kind: string) => new Set(s.payments.filter((p) => p.kind === kind).map((p) => p.payee)).size;
    expect([names('owner'), names('vendor')]).toEqual([25, 10]);
    expect(s.payments.every((p) => p.routing.startsWith('99') && p.reference.startsWith('SAMPLE'))).toBe(true);
    expect(s.payments.filter((p) => !passesAbaChecksum(p.routing))).toHaveLength(1);
    expect(s.tenants).toHaveLength(8);
  });

  it('has settings the generator accepts', () => expect(validateSettings(s.settings, today, true)).toEqual([]));

  it('blocks sample routing numbers outside sample mode', () => {
    expect(pick({ ...s, sample: false }).ready).toEqual([]);
  });

  it('builds a valid file, records it once, then finds every double payment', () => {
    const { ready, recorded, skipped } = pick(s);
    expect([ready.length, recorded.length, skipped.length]).toEqual([29, 4, 3]);

    const options = nachaOptions(s.settings, { on: today, time: '0900', modifier: nextFileIdModifier(s.files, today) }, false);
    const file = generateNacha(buildBatches(ready, s.settings), options);
    expect(checkNacha(file.text)).toEqual([]);
    expect(file.totalCreditCents).toBe(sumCents(ready));
    expect(options.effectiveDate).toBe('2027-01-04');

    const before = compareQueue(s.queue, s.register, s.matchWindowDays);
    expect(before.filter((r) => r.verdict === 'cancel').map((r) => r.item.payee)).toEqual([
      'Raghunath, Priya', 'Samuel Okonjo', 'Summit Ridge Roofing LLC',
    ]);
    expect(before.filter((r) => r.verdict === 'review').map((r) => r.item.payee)).toEqual(['CEDAR POINT LANDSC']);

    const after = recordFile(
      s, { name: 'a.ach', content: file.text, createdOn: today, effectiveDate: options.effectiveDate, prenote: false }, ready,
    );
    expect(pick(after).ready).toEqual([]);
    expect(nextFileIdModifier(after.files, today)).toBe('B');
    const result = compareQueue(after.queue, after.register, after.matchWindowDays);
    // Every active queue line except the owner whose routing number is broken.
    expect(result.filter((r) => r.verdict === 'clear').map((r) => r.item.payee)).toEqual(['Beatrix Colloway']);

    const undone = setFileStatus(after, after.files[0].id, 'void');
    expect(pick(undone).ready).toHaveLength(29);
    expect(undone.register.filter((r) => r.status === 'sent')).toHaveLength(4);
  });

  it('does not register prenotes', () => {
    const after = recordFile(s, { name: 'p', content: 'x', createdOn: today, effectiveDate: today, prenote: true }, pick(s).ready);
    expect(after.register).toHaveLength(s.register.length);
    expect(after.files[0].totalCents).toBe(0);
  });
});

describe('notice templates', () => {
  it('fills known values and keeps gaps visible', () => {
    const values = templateValues({ ...config.settings, companyName: 'Maple Ridge' }, { ...config.outage, startDate: '2026-12-17' });
    expect(fillTemplate('{{company}} {{startDate}} {{recoveryDate}} {{oops}}', values)).toBe(
      'Maple Ridge Dec 17, 2026 [recovery date] [oops]',
    );
  });
});
