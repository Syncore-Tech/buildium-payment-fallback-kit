import { passesAbaChecksum } from './aba';

/**
 * Reads a finished NACHA file back and checks it from the text alone.
 * Deliberately shares no code with the generator, so a mistake there is caught here.
 */

export type RecordType = '1' | '5' | '6' | '7' | '8' | '9' | 'padding';

/** Field name, first and last position (1-based, inclusive), as printed in the NACHA rules. */
export type FieldPosition = readonly [name: string, start: number, end: number];

export const RECORD_NAMES: Record<RecordType, string> = {
  '1': 'File header',
  '5': 'Batch header',
  '6': 'Entry detail',
  '7': 'Addenda',
  '8': 'Batch control',
  '9': 'File control',
  padding: 'Padding',
};

export const LAYOUT: Record<RecordType, FieldPosition[]> = {
  '1': [
    ['Record type', 1, 1],
    ['Priority code', 2, 3],
    ['Immediate destination', 4, 13],
    ['Immediate origin', 14, 23],
    ['File creation date', 24, 29],
    ['File creation time', 30, 33],
    ['File ID modifier', 34, 34],
    ['Record size', 35, 37],
    ['Blocking factor', 38, 39],
    ['Format code', 40, 40],
    ['Destination name', 41, 63],
    ['Origin name', 64, 86],
    ['Reference code', 87, 94],
  ],
  '5': [
    ['Record type', 1, 1],
    ['Service class', 2, 4],
    ['Company name', 5, 20],
    ['Discretionary data', 21, 40],
    ['Company ID', 41, 50],
    ['Entry class (SEC)', 51, 53],
    ['Entry description', 54, 63],
    ['Descriptive date', 64, 69],
    ['Effective entry date', 70, 75],
    ['Settlement date (bank fills in)', 76, 78],
    ['Originator status', 79, 79],
    ['ODFI', 80, 87],
    ['Batch number', 88, 94],
  ],
  '6': [
    ['Record type', 1, 1],
    ['Transaction code', 2, 3],
    ['Receiving bank (RDFI)', 4, 11],
    ['Check digit', 12, 12],
    ['Account number', 13, 29],
    ['Amount (cents)', 30, 39],
    ['ID number', 40, 54],
    ['Payee name', 55, 76],
    ['Discretionary data', 77, 78],
    ['Addenda indicator', 79, 79],
    ['Trace number', 80, 94],
  ],
  '7': [
    ['Record type', 1, 1],
    ['Addenda type', 2, 3],
    ['Payment note', 4, 83],
    ['Addenda sequence', 84, 87],
    ['Entry sequence', 88, 94],
  ],
  '8': [
    ['Record type', 1, 1],
    ['Service class', 2, 4],
    ['Entry and addenda count', 5, 10],
    ['Entry hash', 11, 20],
    ['Total debits (cents)', 21, 32],
    ['Total credits (cents)', 33, 44],
    ['Company ID', 45, 54],
    ['Authentication code', 55, 73],
    ['Reserved', 74, 79],
    ['ODFI', 80, 87],
    ['Batch number', 88, 94],
  ],
  '9': [
    ['Record type', 1, 1],
    ['Batch count', 2, 7],
    ['Block count', 8, 13],
    ['Entry and addenda count', 14, 21],
    ['Entry hash', 22, 31],
    ['Total debits (cents)', 32, 43],
    ['Total credits (cents)', 44, 55],
    ['Reserved', 56, 94],
  ],
  padding: [['Filler', 1, 94]],
};

export function recordType(line: string): RecordType | null {
  if (/^9{94}$/.test(line)) return 'padding';
  return ['1', '5', '6', '7', '8', '9'].includes(line[0]) ? (line[0] as RecordType) : null;
}

/** 1-based inclusive slice. */
export const field = (line: string, start: number, end: number): string => line.slice(start - 1, end);

/** Hides all but the last four characters of the account number, keeping the line length. */
export function maskAccount(line: string): string {
  if (recordType(line) !== '6') return line;
  const account = field(line, 13, 29);
  const visible = account.trimEnd();
  const masked = visible.length > 4 ? '•'.repeat(visible.length - 4) + visible.slice(-4) : '•'.repeat(visible.length);
  return line.slice(0, 12) + masked.padEnd(17) + line.slice(29);
}

interface Tally {
  count: number;
  hash: number;
  debit: number;
  credit: number;
}

const emptyTally = (): Tally => ({ count: 0, hash: 0, debit: 0, credit: 0 });

/** Returns every problem found; an empty list means the file is consistent. */
export function checkNacha(text: string): string[] {
  const problems: string[] = [];
  const lines = text.replace(/(\r?\n)+$/, '').split(/\r?\n/);
  const say = (index: number, message: string) => problems.push(`Line ${index + 1}: ${message}`);

  const compare = (index: number, label: string, actual: string, expected: number, width: number) => {
    const want = String(expected).slice(-width).padStart(width, '0');
    if (actual !== want) say(index, `${label} is ${actual}, expected ${want}`);
  };

  if (lines.length % 10 !== 0) problems.push(`File has ${lines.length} lines, which is not a multiple of 10`);
  if (recordType(lines[0]) !== '1') problems.push('File does not start with a file header');

  const file = emptyTally();
  let batch: Tally | null = null;
  let header = '';
  let batches = 0;
  let controlAt = -1;
  let lastSequence = 0;
  let expectAddenda = '';

  lines.forEach((line, i) => {
    if (line.length !== 94) say(i, `has ${line.length} characters, expected 94`);
    if (/[^\x20-\x7e]/.test(line)) say(i, 'contains characters the ACH format does not allow');
    const type = recordType(line);
    if (expectAddenda && type !== '7') say(i, 'the entry above says an addenda follows, but none does');
    if (controlAt >= 0 && type !== 'padding') say(i, 'only padding may follow the file control record');

    switch (type) {
      case null:
        say(i, 'unknown record type');
        break;
      case '1':
        if (i !== 0) say(i, 'file header is not on the first line');
        break;
      case '5':
        if (batch) say(i, 'batch starts before the last one ended');
        batch = emptyTally();
        header = line;
        batches++;
        if (Number(field(line, 88, 94)) !== batches) say(i, 'batch number is out of order');
        break;
      case '6': {
        if (!batch) {
          say(i, 'entry is outside a batch');
          break;
        }
        const code = field(line, 2, 3);
        const amount = Number(field(line, 30, 39));
        if (!passesAbaChecksum(field(line, 4, 12))) say(i, 'routing number fails the checksum');
        if (!/^\d{10}$/.test(field(line, 30, 39))) say(i, 'amount is not a number');
        if (!field(line, 13, 29).trim()) say(i, 'account number is blank');
        if (/^[23][27]$/.test(code) && amount === 0) say(i, 'live entry has a zero amount');
        if (/^[23][38]$/.test(code) && amount !== 0) say(i, 'prenote entry has an amount');
        const credit = /^[23][23]$/.test(code);
        const debit = /^[23][78]$/.test(code);
        if (!credit && !debit) say(i, `transaction code ${code} is not supported`);
        const service = field(header, 2, 4);
        if ((debit && service === '220') || (credit && service === '225')) say(i, 'entry does not fit the batch service class');
        const sequence = Number(field(line, 88, 94));
        if (sequence <= lastSequence) say(i, 'trace number does not increase');
        lastSequence = sequence;
        batch.count++;
        batch.hash += Number(field(line, 4, 11));
        if (credit) batch.credit += amount;
        else batch.debit += amount;
        break;
      }
      case '7':
        if (!expectAddenda) say(i, 'addenda has no entry above it');
        else if (field(line, 88, 94) !== expectAddenda) say(i, 'addenda belongs to a different entry');
        if (batch) batch.count++;
        break;
      case '8':
        if (!batch) {
          say(i, 'batch control has no batch');
          break;
        }
        compare(i, 'entry count', field(line, 5, 10), batch.count, 6);
        compare(i, 'entry hash', field(line, 11, 20), batch.hash, 10);
        compare(i, 'debit total', field(line, 21, 32), batch.debit, 12);
        compare(i, 'credit total', field(line, 33, 44), batch.credit, 12);
        if (field(line, 2, 4) !== field(header, 2, 4)) say(i, 'service class differs from the batch header');
        if (field(line, 45, 54) !== field(header, 41, 50)) say(i, 'company ID differs from the batch header');
        if (field(line, 80, 94) !== field(header, 80, 94)) say(i, 'ODFI or batch number differs from the batch header');
        file.count += batch.count;
        file.hash += batch.hash;
        file.debit += batch.debit;
        file.credit += batch.credit;
        batch = null;
        break;
      case '9':
        if (batch) say(i, 'file ends inside a batch');
        controlAt = i;
        compare(i, 'batch count', field(line, 2, 7), batches, 6);
        compare(i, 'block count', field(line, 8, 13), Math.ceil(lines.length / 10), 6);
        compare(i, 'entry count', field(line, 14, 21), file.count, 8);
        compare(i, 'entry hash', field(line, 22, 31), file.hash, 10);
        compare(i, 'debit total', field(line, 32, 43), file.debit, 12);
        compare(i, 'credit total', field(line, 44, 55), file.credit, 12);
        break;
      case 'padding':
        if (controlAt < 0) say(i, 'padding appears before the file control record');
        break;
    }
    expectAddenda = type === '6' && field(line, 79, 79) === '1' ? field(line, 88, 94) : '';
  });

  if (controlAt < 0) problems.push('File control record is missing');
  if (batches === 0) problems.push('File has no batches');
  return problems;
}
