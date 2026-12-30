import { describe, expect, it } from 'vitest';
import { entryHash, generateNacha, toAchText, type NachaBatch, type NachaEntry, type NachaOptions } from './nacha';
import { checkNacha, field, LAYOUT, maskAccount } from './nachaCheck';

const entry = (over: Partial<NachaEntry> = {}): NachaEntry => ({
  name: 'Dana Hartwell',
  routing: '021000021',
  account: '123456789',
  accountType: 'checking',
  amountCents: 245000,
  idNumber: 'DRAW-01',
  ...over,
});

const options: NachaOptions = {
  companyName: 'Maple Ridge Property Co',
  companyId: '1234567890',
  immediateDestination: '091000019',
  immediateDestinationName: 'Test Bank',
  immediateOrigin: '1234567890',
  immediateOriginName: '',
  odfiRouting: '091000019',
  effectiveDate: '2026-12-22',
  createdOn: '2026-12-21',
  createdTime: '0905',
  fileIdModifier: 'A',
};

const owners = (...entries: NachaEntry[]): NachaBatch => ({ sec: 'PPD', description: 'OWNER DRAW', entries });
const vendors = (...entries: NachaEntry[]): NachaBatch => ({ sec: 'CCD', description: 'VENDOR PAY', entries });

const twoBatches = [
  owners(entry(), entry({ name: 'Priya Raghunath', routing: '011401533', accountType: 'savings', amountCents: 311001 })),
  vendors(entry({ name: 'Clearbrook Plumbing Inc', routing: '091000019', account: '0042-77', amountCents: 84550 })),
];

describe('generateNacha', () => {
  it('writes the exact records the format defines', () => {
    // Typed out by hand from the published layout, not copied from program output.
    const { lines } = generateNacha([owners(entry())], options);
    expect(lines.slice(0, 5)).toEqual([
      '101 09100001912345678902612210905A094101TEST BANK              MAPLE RIDGE PROPERTY CO        ',
      '5220MAPLE RIDGE PROP                    1234567890PPDOWNER DRAW261222261222   1091000010000001',
      '622021000021123456789        0000245000DRAW-01        DANA HARTWELL           0091000010000001',
      '82200000010002100002000000000000000000245000' + '1234567890' + ' '.repeat(25) + '091000010000001',
      '9000001000001000000010002100002000000000000000000245000' + ' '.repeat(39),
    ]);
  });

  it('makes every record 94 characters', () => {
    const long = entry({ name: 'A very long payee name that will not fit', idNumber: 'X'.repeat(40), addenda: 'Y'.repeat(200) });
    const { lines } = generateNacha([owners(long), ...twoBatches], options);
    expect(new Set(lines.map((l) => l.length))).toEqual(new Set([94]));
  });

  it('pads with lines of 9s to a multiple of 10 and counts blocks', () => {
    // Four fixed records plus entries: 1, 5, 6 and 7 entries give 5, 9, 10 and 11 lines.
    for (const [count, total, blocks] of [[1, 10, 1], [5, 10, 1], [6, 10, 1], [7, 20, 2]]) {
      const file = generateNacha([owners(...Array.from({ length: count }, () => entry()))], options);
      expect(file.lines).toHaveLength(total);
      expect(file.blockCount).toBe(blocks);
      expect(file.lines.slice(count + 4)).toEqual(Array(total - count - 4).fill('9'.repeat(94)));
      expect(field(file.lines[count + 3], 8, 13)).toBe(String(blocks).padStart(6, '0'));
    }
  });

  it('writes batch and file control totals', () => {
    const { lines } = generateNacha(twoBatches, options);
    const controls = lines.filter((l) => l[0] === '8');
    expect(controls.map((l) => field(l, 5, 10))).toEqual(['000002', '000001']);
    expect(controls.map((l) => Number(field(l, 33, 44)))).toEqual([556001, 84550]);
    // 02100002 + 01140153 and 09100001
    expect(controls.map((l) => field(l, 11, 20))).toEqual(['0003240155', '0009100001']);

    const fileControl = lines.find((l) => /^90/.test(l))!;
    expect(field(fileControl, 2, 7)).toBe('000002');
    expect(field(fileControl, 14, 21)).toBe('00000003');
    expect(field(fileControl, 22, 31)).toBe('0012340156');
    expect(Number(field(fileControl, 32, 43))).toBe(0);
    expect(Number(field(fileControl, 44, 55))).toBe(640551);
  });

  it('keeps only the last ten digits of a large entry hash', () => {
    expect(entryHash(['021000021', '091000019'])).toBe('0011200003');
    // 200 x 72000000 = 14,400,000,000
    expect(entryHash(Array(200).fill('720000000'))).toBe('4400000000');
  });

  it('uses the right transaction codes', () => {
    const codes = (o: Partial<NachaOptions>) =>
      generateNacha([owners(entry(), entry({ accountType: 'savings' }))], { ...options, ...o })
        .lines.filter((l) => l[0] === '6')
        .map((l) => field(l, 2, 3));
    expect(codes({})).toEqual(['22', '32']);
    expect(codes({ prenote: true })).toEqual(['23', '33']);
  });

  it('makes prenotes zero-dollar, without offset or addenda', () => {
    const file = generateNacha([owners(entry({ addenda: 'June' }))], {
      ...options,
      prenote: true,
      offset: { routing: '091000019', account: '555', accountType: 'checking' },
    });
    expect(file.entryAddendaCount).toBe(1);
    expect(file.totalCreditCents).toBe(0);
    expect(checkNacha(file.text)).toEqual([]);
  });

  it('counts addenda records and links them to their entry', () => {
    const file = generateNacha([owners(entry({ addenda: 'June draw, 12 Alder Ct' }), entry())], options);
    const addenda = file.lines.filter((l) => l[0] === '7');
    expect(addenda).toHaveLength(1);
    expect(addenda[0].slice(0, 25)).toBe('705JUNE DRAW, 12 ALDER CT');
    expect(field(addenda[0], 84, 94)).toBe('00010000001');
    expect([file.entryCount, file.entryAddendaCount]).toEqual([2, 3]);
    expect(checkNacha(file.text)).toEqual([]);
  });

  it('balances each batch with a debit when asked', () => {
    const file = generateNacha(twoBatches, {
      ...options,
      offset: { routing: '091000019', account: '555001', accountType: 'checking' },
    });
    expect(file.totalDebitCents).toBe(640551);
    expect(file.totalCreditCents).toBe(640551);
    expect(file.lines.filter((l) => l.startsWith('5200'))).toHaveLength(2);
    expect(file.lines.filter((l) => l.startsWith('627'))).toHaveLength(2);
    expect(checkNacha(file.text)).toEqual([]);
  });

  it('right-justifies a 9-digit immediate origin and honours line endings', () => {
    const file = generateNacha([owners(entry())], { ...options, immediateOrigin: '091000019', lineEnding: '\n' });
    expect(field(file.lines[0], 14, 23)).toBe(' 091000019');
    expect(file.text).not.toContain('\r');
    expect(file.text.split('\n')).toHaveLength(11);
  });

  it('refuses entries that must not reach a bank', () => {
    const bad: Partial<NachaEntry>[] = [
      { amountCents: 0 },
      { amountCents: -100 },
      { amountCents: 10.5 },
      { amountCents: 10_000_000_000 },
      { routing: '021000022' },
      { account: '' },
      { account: '1'.repeat(18) },
      { name: '北京' },
    ];
    for (const over of bad) expect(() => generateNacha([owners(entry(over))], options), JSON.stringify(over)).toThrow();
    expect(() => generateNacha([], options)).toThrow('no payments');
  });

  it('reduces names to characters banks accept', () => {
    expect(toAchText('Héctor Villaseñor’s – Café')).toBe("HECTOR VILLASENOR'S - CAFE");
  });
});

describe('checkNacha', () => {
  const { text, lines } = generateNacha(twoBatches, options);
  const swap = (index: number, start: number, value: string) =>
    lines.map((l, i) => (i === index ? l.slice(0, start - 1) + value + l.slice(start - 1 + value.length) : l)).join('\n');

  it('accepts a good file', () => expect(checkNacha(text)).toEqual([]));

  it('finds a changed amount, routing number, count, and block count', () => {
    expect(checkNacha(swap(2, 30, '0000245001')).join()).toContain('credit total');
    expect(checkNacha(swap(2, 4, '021000022')).join()).toContain('checksum');
    expect(checkNacha(swap(4, 5, '000009')).join()).toContain('entry count');
    expect(checkNacha(swap(8, 8, '000002')).join()).toContain('block count');
  });

  it('finds missing padding, short lines and truncated files', () => {
    expect(checkNacha(lines.slice(0, 9).join('\n')).join()).toContain('multiple of 10');
    expect(checkNacha(text.replace('DANA HARTWELL ', 'DANA HARTWELL')).join()).toContain('93 characters');
    expect(checkNacha(lines.slice(0, 5).join('\n')).join()).toContain('File control record is missing');
  });

  it('covers all 94 positions of every record type', () => {
    for (const [type, positions] of Object.entries(LAYOUT)) {
      let next = 1;
      for (const [name, start, end] of positions) {
        expect(start, `${type} ${name}`).toBe(next);
        next = end + 1;
      }
      expect(next, type).toBe(95);
    }
  });

  it('masks accounts without changing the line length', () => {
    const masked = maskAccount(lines[2]);
    expect(masked).toHaveLength(94);
    expect(masked).not.toContain('123456789');
    expect(field(masked, 13, 29).trim()).toBe('•••••6789');
  });
});
