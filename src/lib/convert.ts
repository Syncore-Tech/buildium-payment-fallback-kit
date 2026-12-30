import type { AccountType, Kind, Payment, QueueItem, TenantItem } from '../types';
import { parseDate } from './dates';
import { uid } from './id';
import { parseCents } from './money';

type Row = Record<string, string>;

export function readKind(raw: string): Kind | '' {
  const owner = /\b(owner|draw|distribution)s?\b/i.test(raw);
  const vendor = /\b(vendor|bill|contractor)s?\b/i.test(raw);
  if (owner === vendor) return '';
  return owner ? 'owner' : 'vendor';
}

export function readAccountType(raw: string): AccountType | '' {
  const savings = /\b(savings?|sav)\b/i.test(raw);
  const checking = /\b(checking|chequing|chk|dda)\b/i.test(raw);
  if (savings === checking) return '';
  return savings ? 'savings' : 'checking';
}

export function toPayment(r: Row): Payment {
  return {
    id: uid(),
    payee: r.payee ?? '',
    kind: readKind(r.kind ?? ''),
    routing: (r.routing ?? '').replace(/[\s-]/g, ''),
    account: (r.account ?? '').replace(/\s/g, ''),
    accountType: readAccountType(r.accountType ?? ''),
    amountCents: parseCents(r.amount ?? ''),
    amountRaw: r.amount ?? '',
    reference: r.reference ?? '',
    sec: '',
    include: true,
  };
}

export function toQueueItem(r: Row): QueueItem {
  const cents = parseCents(r.amount ?? '');
  return {
    id: uid(),
    payee: r.payee ?? '',
    // Exports often show money going out as a negative number.
    amountCents: cents === null ? null : Math.abs(cents),
    amountRaw: r.amount ?? '',
    date: parseDate(r.date ?? ''),
    reference: r.reference ?? '',
    status: r.status ?? '',
    handled: false,
  };
}

/** Returns null when the row has no tenant, an unreadable amount or nothing owed, so the caller can report it. */
export function toTenant(r: Row): TenantItem | null {
  const amount = r.amount ? parseCents(r.amount) : 0;
  const fee = r.lateFee ? parseCents(r.lateFee) : 0;
  if (!r.tenant || amount === null || fee === null || (amount === 0 && fee === 0)) return null;
  return {
    id: uid(),
    tenant: r.tenant,
    unit: r.unit ?? '',
    amountCents: Math.abs(amount),
    dueDate: parseDate(r.date ?? ''),
    method: r.method ?? '',
    status: 'todo',
    lateFeeCents: Math.abs(fee),
    lateFeeReversed: false,
  };
}
