import { describe, expect, it } from 'vitest';
import { abaCheckDigit, passesAbaChecksum, routingProblem } from './aba';
import { readAccountType, readKind } from './convert';
import { decodeCsv, parseCsv, toCsv } from './csv';
import { fedHolidays, isBankingDay, nextBankingDay, parseDate } from './dates';
import { applyMapping, guessMapping, PAYMENT_FIELDS, QUEUE_FIELDS } from './mapping';
import { formatCents, parseCents } from './money';

describe('ABA routing numbers', () => {
  it('accepts real published numbers', () => {
    for (const r of ['021000021', '011401533', '091000019', '122105155']) {
      expect(passesAbaChecksum(r), r).toBe(true);
      expect(routingProblem(r), r).toBeNull();
    }
  });

  it('catches every single-digit typo', () => {
    const good = '021000021';
    for (let i = 0; i < 9; i++) {
      for (let d = 0; d < 10; d++) {
        const typo = good.slice(0, i) + d + good.slice(i + 1);
        expect(passesAbaChecksum(typo)).toBe(typo === good);
      }
    }
  });

  it('rejects the wrong length, letters, zeros and unused prefixes', () => {
    expect(passesAbaChecksum('02100002')).toBe(false);
    expect(passesAbaChecksum('02100002A')).toBe(false);
    expect(routingProblem('')).toContain('missing');
    expect(routingProblem('000000000')).toContain('zeros');
    expect(abaCheckDigit('50000000')).toBe(5);
    expect(routingProblem('500000005')).toContain('no US bank');
  });

  it('suggests the lost leading zero', () => {
    expect(routingProblem('21000021')).toContain('021000021');
  });

  it('accepts sample numbers only in sample mode', () => {
    expect(passesAbaChecksum('990001106')).toBe(true);
    expect(routingProblem('990001106')).toContain('sample');
    expect(routingProblem('990001106', true)).toBeNull();
  });
});

describe('money', () => {
  it.each([
    ['1234.5', 123450], ['$1,234.56', 123456], ['(100.00)', -10000], ['-$5', -500], ['$-5.00', -500], ['5.00-', -500],
    ['0', 0], ['.99', 99], ['USD 12', 1200], ['1,234,567.89', 123456789], ['19.99', 1999],
  ])('reads %s', (raw, cents) => expect(parseCents(raw)).toBe(cents));

  it.each(['', 'abc', '1,23', '1.234,56', '12.345', '1 000', '$', '.', '--5'])('refuses to guess at "%s"', (raw) =>
    expect(parseCents(raw)).toBeNull(),
  );

  it('formats cents', () => {
    expect(formatCents(123456789)).toBe('$1,234,567.89');
    expect(formatCents(-5)).toBe('-$0.05');
  });
});

describe('dates', () => {
  it('reads common export formats and rejects impossible dates', () => {
    for (const raw of ['2026-12-07', '12/7/2026', '12/07/26', '12-07-2026', '2026-12-07T10:00:00Z', '12/7/2026 9:00 AM']) {
      expect(parseDate(raw), raw).toBe('2026-12-07');
    }
    for (const raw of ['', '2/30/2026', '13/1/2026', 'soon']) expect(parseDate(raw), raw).toBe('');
  });

  it('knows Federal Reserve holidays', () => {
    expect(fedHolidays(2026)).toEqual([
      '2026-01-01', '2026-01-19', '2026-02-16', '2026-05-25', '2026-06-19', '2026-07-04',
      '2026-09-07', '2026-10-12', '2026-11-11', '2026-11-26', '2026-12-25',
    ]);
    // July 4, 2027 is a Sunday, so banks close on Monday.
    expect(isBankingDay('2027-07-05')).toBe(false);
    // July 4, 2026 is a Saturday, so the Fed stays open on Friday.
    expect(isBankingDay('2026-07-03')).toBe(true);
  });

  it('skips New Year and the weekend', () => expect(nextBankingDay('2026-12-31')).toBe('2027-01-04'));
});

describe('CSV', () => {
  it('handles quotes, line breaks in cells, BOM, CRLF and blank lines', () => {
    const t = parseCsv('\uFEFFName,Memo\r\n"Hart, Dana","said ""hi""\nthen left"\r\n\r\nLee,\r\n');
    expect(t.headers).toEqual(['Name', 'Memo']);
    expect(t.rows).toEqual([['Hart, Dana', 'said "hi"\nthen left'], ['Lee', '']]);
    expect(t.unevenRows).toEqual([]);
  });

  it('detects semicolons and tabs, and reports uneven rows', () => {
    expect(parseCsv('a;b\n1,5;2').rows).toEqual([['1,5', '2']]);
    expect(parseCsv('a\tb\n1\t2').rows).toEqual([['1', '2']]);
    expect(parseCsv('a,b\n1,2\n1,2,3').unevenRows).toEqual([2]);
  });

  it('skips report titles above the header', () => {
    const t = parseCsv('Owner draws\nDec 2026\n\nPayee;Amount;Memo\nAnn;5;x\n');
    expect([t.headers, t.rows, t.skippedLines]).toEqual([['Payee', 'Amount', 'Memo'], [['Ann', '5', 'x']], 2]);
    expect(parseCsv('Name\nAnn').skippedLines).toBe(0);
  });

  it('reads older Excel encodings and refuses workbooks', () => {
    expect(decodeCsv(Uint8Array.from([0x56, 0xf1]))).toBe('Vñ');
    expect(decodeCsv(new TextEncoder().encode('Vñ'))).toBe('Vñ');
    expect(() => decodeCsv(Uint8Array.from([0x50, 0x4b, 3, 4]))).toThrow('save it as CSV');
  });

  it('explains files it cannot use', () => {
    expect(() => parseCsv('')).toThrow('empty');
    expect(() => parseCsv('a,b')).toThrow('header row');
    expect(() => parseCsv('a,b\n"x,1')).toThrow('cut off');
  });

  it('round-trips and defuses formulas on export', () => {
    expect(parseCsv(toCsv([['a', 'b'], ['x,"y"', '-12.50']])).rows).toEqual([['x,"y"', '-12.50']]);
    expect(toCsv([['=HYPERLINK("x")']])).toContain("'=HYPERLINK");
  });
});

describe('column mapping', () => {
  it('does not confuse account number with account type', () => {
    const headers = ['Account Type', 'Bank Account', 'Payee', 'ABA', 'Payment Amount', 'Payee Type'];
    expect(guessMapping(headers, PAYMENT_FIELDS)).toEqual({
      payee: 2, kind: 5, routing: 3, account: 1, accountType: 0, amount: 4, reference: -1,
    });
  });

  it('leaves ambiguous columns for the user', () => {
    const m = guessMapping(['Payee', 'Gross amount', 'Net amount', 'Date'], QUEUE_FIELDS);
    expect(m.amount).toBe(-1);
    expect(m.date).toBe(3);
  });

  it('uses the fallback only for blank cells', () => {
    const rows = applyMapping([['Ann', ''], ['Bob', 'Savings']], { payee: 0, accountType: 1 }, { accountType: 'checking' });
    expect(rows.map((r) => r.accountType)).toEqual(['checking', 'Savings']);
  });

  it('reads types and leaves unclear ones blank', () => {
    expect(['Owner Draw', 'Vendor Bill', 'Owner bill', 'x'].map(readKind)).toEqual(['owner', 'vendor', '', '']);
    expect(['Checking', 'SAV', 'Business Checking', ''].map(readAccountType)).toEqual(['checking', 'savings', 'checking', '']);
  });
});
