import type { AccountType, IsoDate, Sec } from '../types';
import { passesAbaChecksum } from './aba';
import { isIsoDate, yymmdd } from './dates';

/**
 * NACHA (ACH) file builder. Pure: same input, same text.
 * Every record is 94 characters. Amounts are integer cents.
 */

export const RECORD_LENGTH = 94;
export const BLOCKING_FACTOR = 10;
export const MAX_ENTRY_CENTS = 9_999_999_999;
const MAX_TOTAL_CENTS = 999_999_999_999;

export interface NachaEntry {
  name: string;
  routing: string;
  account: string;
  accountType: AccountType;
  amountCents: number;
  /** Shown to the receiver's bank as the individual/identification number (15 characters). */
  idNumber: string;
  /** Optional payment note, sent as one addenda (type 7) record. */
  addenda?: string;
}

export interface NachaBatch {
  sec: Sec;
  /** Statement description, up to 10 characters. */
  description: string;
  entries: NachaEntry[];
}

export interface NachaOptions {
  companyName: string;
  companyId: string;
  immediateDestination: string;
  immediateDestinationName: string;
  immediateOrigin: string;
  immediateOriginName: string;
  odfiRouting: string;
  effectiveDate: IsoDate;
  createdOn: IsoDate;
  /** 24-hour time, HHMM. */
  createdTime: string;
  /** A-Z or 0-9; different for each file created on the same day. */
  fileIdModifier: string;
  /** Zero-dollar test entries that check account details without moving money. */
  prenote?: boolean;
  /** Adds one debit per batch from this account, for banks that need balanced files. */
  offset?: { routing: string; account: string; accountType: AccountType };
  lineEnding?: '\r\n' | '\n';
}

export interface NachaFile {
  text: string;
  lines: string[];
  entryCount: number;
  entryAddendaCount: number;
  batchCount: number;
  blockCount: number;
  entryHash: string;
  totalDebitCents: number;
  totalCreditCents: number;
}

/** Plain ASCII upper case: accents are dropped, anything else unsupported becomes a space. */
export function toAchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

const text = (value: string, length: number) => toAchText(value).slice(0, length).padEnd(length);
const blank = (length: number) => ' '.repeat(length);

function number(value: number | string, length: number): string {
  const digits = String(value);
  if (!/^\d+$/.test(digits)) throw new Error(`Expected a whole number, got "${digits}"`);
  if (digits.length > length) throw new Error(`${digits} does not fit in ${length} digits`);
  return digits.padStart(length, '0');
}

function record(...parts: string[]): string {
  const line = parts.join('');
  if (line.length !== RECORD_LENGTH) throw new Error(`Record is ${line.length} characters, expected 94`);
  return line;
}

/** Sum of the first eight routing digits of every entry, keeping the last ten digits. */
export function entryHash(routings: string[]): string {
  const sum = routings.reduce((total, r) => total + Number(r.slice(0, 8)), 0);
  return String(sum).slice(-10).padStart(10, '0');
}

function transactionCode(type: AccountType, direction: 'credit' | 'debit', prenote: boolean): string {
  const base = type === 'checking' ? 20 : 30;
  return String(base + (direction === 'credit' ? 2 : 7) + (prenote ? 1 : 0));
}

function assertRouting(routing: string, label: string): void {
  if (!passesAbaChecksum(routing)) throw new Error(`${label}: routing number is not valid`);
}

function assertAccount(account: string, label: string): void {
  if (!/^[0-9A-Za-z-]{1,17}$/.test(account)) throw new Error(`${label}: account number is not valid`);
}

export function generateNacha(batches: NachaBatch[], options: NachaOptions): NachaFile {
  const prenote = options.prenote ?? false;
  if (batches.length === 0 || batches.some((b) => b.entries.length === 0)) {
    throw new Error('There are no payments to put in the file');
  }
  assertRouting(options.odfiRouting, 'Your bank (ODFI)');
  assertRouting(options.immediateDestination, 'Immediate destination');
  if (!/^[0-9A-Z]{9,10}$/i.test(options.immediateOrigin)) throw new Error('Immediate origin must be 9 or 10 characters');
  if (!/^[0-9A-Z]{1,10}$/i.test(options.companyId)) throw new Error('Company ID must be 1 to 10 characters');
  if (!/^[A-Z0-9]$/.test(options.fileIdModifier)) throw new Error('File ID modifier must be one character, A-Z or 0-9');
  if (!/^([01]\d|2[0-3])[0-5]\d$/.test(options.createdTime)) throw new Error('Creation time must be HHMM');
  if (!isIsoDate(options.effectiveDate) || !isIsoDate(options.createdOn)) throw new Error('A file date is not valid');
  if (!toAchText(options.companyName)) throw new Error('Company name is missing');

  const odfi = options.odfiRouting.slice(0, 8);
  const lines: string[] = [
    record(
      '1',
      '01',
      options.immediateDestination.padStart(10),
      options.immediateOrigin.toUpperCase().padStart(10),
      yymmdd(options.createdOn),
      options.createdTime,
      options.fileIdModifier,
      '094',
      '10',
      '1',
      text(options.immediateDestinationName, 23),
      text(options.immediateOriginName || options.companyName, 23),
      blank(8),
    ),
  ];

  const allRoutings: string[] = [];
  let sequence = 0;
  let entryCount = 0;
  let entryAddendaCount = 0;
  let fileDebit = 0;
  let fileCredit = 0;

  batches.forEach((batch, index) => {
    const batchNumber = number(index + 1, 7);
    const companyId = text(options.companyId, 10);
    const withOffset = options.offset !== undefined && !prenote;
    const serviceClass = withOffset ? '200' : '220';
    const routings: string[] = [];
    let debit = 0;
    let credit = 0;
    let count = 0;

    if (!toAchText(batch.description)) throw new Error('Entry description is missing');
    lines.push(
      record(
        '5',
        serviceClass,
        text(options.companyName, 16),
        blank(20),
        companyId,
        batch.sec,
        text(batch.description, 10),
        yymmdd(options.effectiveDate),
        yymmdd(options.effectiveDate),
        blank(3),
        '1',
        odfi,
        batchNumber,
      ),
    );

    const addEntry = (e: NachaEntry, direction: 'credit' | 'debit') => {
      const label = e.name || 'Unnamed payee';
      assertRouting(e.routing, label);
      assertAccount(e.account, label);
      if (!toAchText(e.name)) throw new Error(`${label}: name has no characters the ACH format supports`);
      const amount = prenote ? 0 : e.amountCents;
      if (!Number.isSafeInteger(amount) || amount < 0 || (amount === 0 && !prenote)) {
        throw new Error(`${label}: amount must be more than zero`);
      }
      if (amount > MAX_ENTRY_CENTS) throw new Error(`${label}: amount is over the ACH limit of $99,999,999.99`);

      const seq = number(++sequence, 7);
      const note = prenote ? '' : toAchText(e.addenda ?? '');
      lines.push(
        record(
          '6',
          transactionCode(e.accountType, direction, prenote),
          e.routing,
          e.account.padEnd(17),
          number(amount, 10),
          text(e.idNumber, 15),
          text(e.name, 22),
          blank(2),
          note ? '1' : '0',
          odfi,
          seq,
        ),
      );
      if (note) lines.push(record('7', '05', text(note, 80), '0001', seq));
      routings.push(e.routing);
      count += note ? 2 : 1;
      entryCount++;
      if (direction === 'credit') credit += amount;
      else debit += amount;
    };

    batch.entries.forEach((e) => addEntry(e, 'credit'));
    if (withOffset && options.offset) {
      addEntry({ ...options.offset, name: options.companyName, amountCents: credit, idNumber: 'OFFSET' }, 'debit');
    }
    if (credit > MAX_TOTAL_CENTS) throw new Error('Batch total is too large');

    lines.push(
      record(
        '8',
        serviceClass,
        number(count, 6),
        entryHash(routings),
        number(debit, 12),
        number(credit, 12),
        companyId,
        blank(19),
        blank(6),
        odfi,
        batchNumber,
      ),
    );

    allRoutings.push(...routings);
    entryAddendaCount += count;
    fileDebit += debit;
    fileCredit += credit;
  });

  const blockCount = Math.ceil((lines.length + 1) / BLOCKING_FACTOR);
  const hash = entryHash(allRoutings);
  lines.push(
    record(
      '9',
      number(batches.length, 6),
      number(blockCount, 6),
      number(entryAddendaCount, 8),
      hash,
      number(fileDebit, 12),
      number(fileCredit, 12),
      blank(39),
    ),
  );
  while (lines.length % BLOCKING_FACTOR !== 0) lines.push('9'.repeat(RECORD_LENGTH));

  const eol = options.lineEnding ?? '\r\n';
  return {
    text: lines.join(eol) + eol,
    lines,
    entryCount,
    entryAddendaCount,
    batchCount: batches.length,
    blockCount,
    entryHash: hash,
    totalDebitCents: fileDebit,
    totalCreditCents: fileCredit,
  };
}
