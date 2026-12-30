import type { IsoDate } from '../types';

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
const make = (y: number, m: number, d: number): IsoDate => `${y}-${pad(m)}-${pad(d)}`;
const utc = (iso: IsoDate) => Date.parse(`${iso}T00:00:00Z`);
const fromUtc = (ms: number): IsoDate => new Date(ms).toISOString().slice(0, 10);

/** Local calendar date. Not toISOString(), which shifts the day for US evenings. */
export function localIso(d: Date = new Date()): IsoDate {
  return make(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function isIsoDate(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(utc(text)) && fromUtc(utc(text)) === text;
}

/** Accepts 2026-12-17, 12/17/2026, 12/17/26 and 12-17-2026, with an optional time after it. */
export function parseDate(raw: string): IsoDate | '' {
  const text = raw.trim();
  let iso = '';
  const a = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(text);
  const b = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})(?:[ ,].*)?$/.exec(text);
  if (a) iso = make(Number(a[1]), Number(a[2]), Number(a[3]));
  else if (b) iso = make(Number(b[3]) + (b[3].length === 2 ? 2000 : 0), Number(b[1]), Number(b[2]));
  return isIsoDate(iso) ? iso : '';
}

export const addDays = (iso: IsoDate, days: number): IsoDate => fromUtc(utc(iso) + days * DAY);
export const diffDays = (a: IsoDate, b: IsoDate): number => Math.round((utc(b) - utc(a)) / DAY);
export const yymmdd = (iso: IsoDate): string => iso.slice(2).replace(/-/g, '');

export function formatDate(iso: IsoDate | ''): string {
  if (!isIsoDate(iso)) return '';
  return new Date(utc(iso)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

const weekday = (iso: IsoDate) => new Date(utc(iso)).getUTCDay();

/** Federal Reserve holidays. Sunday holidays move to Monday; Saturday ones are not moved. */
export function fedHolidays(year: number): IsoDate[] {
  const nth = (month: number, day: number, n: number) => {
    const first = make(year, month, 1);
    return addDays(first, ((day - weekday(first) + 7) % 7) + (n - 1) * 7);
  };
  const may31 = make(year, 5, 31);
  const memorialDay = addDays(may31, -((weekday(may31) + 6) % 7));
  const fixed = [make(year, 1, 1), make(year, 6, 19), make(year, 7, 4), make(year, 11, 11), make(year, 12, 25)];
  return [
    ...fixed.map((d) => (weekday(d) === 0 ? addDays(d, 1) : d)),
    nth(1, 1, 3),
    nth(2, 1, 3),
    memorialDay,
    nth(9, 1, 1),
    nth(10, 1, 2),
    nth(11, 4, 4),
  ].sort();
}

export function isBankingDay(iso: IsoDate): boolean {
  const day = weekday(iso);
  return day !== 0 && day !== 6 && !fedHolidays(Number(iso.slice(0, 4))).includes(iso);
}

/** First banking day strictly after the given date. */
export function nextBankingDay(after: IsoDate): IsoDate {
  let d = addDays(after, 1);
  while (!isBankingDay(d)) d = addDays(d, 1);
  return d;
}
