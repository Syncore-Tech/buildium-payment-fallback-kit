import { initialState } from '../config';
import type { AppState } from '../types';

/** Reads saved app data, from localStorage or a backup file. Pure; throws when the data cannot be trusted. */

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const cents = (v: unknown) => Number.isSafeInteger(v);
const centsOrNull = (v: unknown) => v === null || cents(v);
const strings = (item: Json, ...keys: string[]) => keys.every((k) => typeof item[k] === 'string');
const oneOf = (v: unknown, ...allowed: string[]) => typeof v === 'string' && allowed.includes(v);

const ITEM_CHECKS: Record<'payments' | 'register' | 'files' | 'queue' | 'tenants', (item: Json) => boolean> = {
  payments: (p) =>
    strings(p, 'id', 'payee', 'kind', 'routing', 'account', 'accountType', 'amountRaw', 'reference', 'sec') &&
    // An unknown value here would fit no batch, so the payment would silently miss the bank file.
    oneOf(p.kind, '', 'owner', 'vendor') &&
    oneOf(p.accountType, '', 'checking', 'savings') &&
    oneOf(p.sec, '', 'PPD', 'CCD') &&
    centsOrNull(p.amountCents) &&
    typeof p.include === 'boolean',
  register: (r) =>
    strings(r, 'id', 'payee', 'kind', 'date', 'reference', 'accountLast4') &&
    cents(r.amountCents) &&
    oneOf(r.status, 'prepared', 'sent', 'void') &&
    oneOf(r.method, 'nacha', 'check', 'transfer', 'wire', 'cash', 'other'),
  files: (f) => strings(f, 'id', 'name', 'content', 'createdOn', 'effectiveDate') && cents(f.totalCents) && cents(f.count),
  queue: (q) => strings(q, 'id', 'payee', 'amountRaw', 'date', 'reference', 'status') && centsOrNull(q.amountCents),
  tenants: (t) =>
    strings(t, 'id', 'tenant', 'unit', 'dueDate', 'method') &&
    cents(t.amountCents) &&
    cents(t.lateFeeCents) &&
    oneOf(t.status, 'todo', 'contacted', 'repaid'),
};

/** Fills fields added since the data was saved, and refuses fields of the wrong type. */
function withDefaults<T extends object>(base: T, saved: unknown, name: string): T {
  if (saved === undefined) return base;
  if (!isObject(saved)) throw new Error(`${name} is damaged`);
  for (const [key, value] of Object.entries(base)) {
    if (key in saved && typeof saved[key] !== typeof value) throw new Error(`${name} is damaged`);
  }
  return { ...base, ...saved };
}

function readSettings(base: AppState['settings'], saved: unknown): AppState['settings'] {
  const s = withDefaults(base, saved, 'settings');
  const valid =
    oneOf(s.ownerSec, 'PPD', 'CCD') &&
    oneOf(s.vendorSec, 'PPD', 'CCD') &&
    oneOf(s.offsetAccountType, 'checking', 'savings') &&
    oneOf(s.lineEnding, 'crlf', 'lf');
  if (!valid) throw new Error('settings is damaged');
  return s;
}

export function parseState(raw: string): AppState {
  const saved: unknown = JSON.parse(raw);
  if (!isObject(saved) || saved.version !== 1) throw new Error('Unknown data version');
  const base = initialState();
  const lists: Json = {};
  for (const [key, isValid] of Object.entries(ITEM_CHECKS)) {
    const list = saved[key] ?? [];
    if (!Array.isArray(list) || !list.every((item) => isObject(item) && isValid(item))) throw new Error(`${key} is damaged`);
    lists[key] = list;
  }
  return {
    ...base,
    ...lists,
    sample: saved.sample === true,
    matchWindowDays: cents(saved.matchWindowDays) ? (saved.matchWindowDays as number) : base.matchWindowDays,
    settings: readSettings(base.settings, saved.settings),
    outage: withDefaults(base.outage, saved.outage, 'outage'),
    checklist: isObject(saved.checklist) ? (saved.checklist as AppState['checklist']) : {},
  };
}
