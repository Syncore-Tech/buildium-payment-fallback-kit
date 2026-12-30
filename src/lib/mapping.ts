export interface FieldDef {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
  /** Values the user can choose for rows where the column is blank or not mapped. */
  fallback?: { value: string; label: string }[];
}

/** Field key to column index; -1 means not mapped. */
export type Mapping = Record<string, number>;

const normal = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Exact header matches first, then a containment match only when it is the single
 * candidate. Anything ambiguous stays unmapped so the user decides: a wrong guess
 * here would put money in the wrong account.
 */
export function guessMapping(headers: string[], fields: FieldDef[]): Mapping {
  const names = headers.map(normal);
  const used = new Set<number>();
  const mapping: Mapping = Object.fromEntries(fields.map((f) => [f.key, -1]));

  for (const field of fields) {
    for (const alias of field.aliases.map(normal)) {
      const hits = names.flatMap((n, i) => (n === alias && !used.has(i) ? [i] : []));
      if (hits.length === 1) {
        mapping[field.key] = hits[0];
        used.add(hits[0]);
      }
      if (hits.length > 0) break;
    }
  }

  const candidates = fields
    .filter((f) => mapping[f.key] === -1)
    .map((f) => ({
      key: f.key,
      hits: names.flatMap((n, i) =>
        !used.has(i) && f.aliases.some((a) => ` ${n} `.includes(` ${normal(a)} `)) ? [i] : [],
      ),
    }));
  for (const { key, hits } of candidates) {
    const contested = candidates.some((c) => c.key !== key && c.hits.includes(hits[0]));
    if (hits.length === 1 && !contested) mapping[key] = hits[0];
  }
  return mapping;
}

export function applyMapping(
  rows: string[][],
  mapping: Mapping,
  fallbacks: Record<string, string> = {},
): Record<string, string>[] {
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(mapping).map(([key, col]) => {
        const value = col >= 0 ? (row[col] ?? '') : '';
        return [key, value || (fallbacks[key] ?? '')];
      }),
    ),
  );
}

export const PAYMENT_FIELDS: FieldDef[] = [
  {
    key: 'payee',
    label: 'Payee name',
    required: true,
    aliases: ['payee name', 'payee', 'pay to', 'name', 'owner name', 'vendor name'],
  },
  {
    key: 'kind',
    label: 'Owner or vendor',
    required: true,
    aliases: ['payee type', 'payment type', 'type', 'owner vendor', 'category'],
    fallback: [
      { value: 'owner', label: 'Owner' },
      { value: 'vendor', label: 'Vendor' },
    ],
  },
  {
    key: 'routing',
    label: 'Routing number',
    required: true,
    aliases: ['routing number', 'routing', 'aba', 'routing no', 'aba number', 'bank routing number'],
  },
  {
    key: 'account',
    label: 'Account number',
    required: true,
    aliases: ['account number', 'account no', 'account', 'bank account number', 'bank account'],
  },
  {
    key: 'accountType',
    label: 'Account type',
    required: true,
    aliases: ['account type', 'bank account type', 'checking savings', 'acct type'],
    fallback: [
      { value: 'checking', label: 'Checking' },
      { value: 'savings', label: 'Savings' },
    ],
  },
  {
    key: 'amount',
    label: 'Amount',
    required: true,
    aliases: ['amount', 'payment amount', 'total', 'draw amount', 'amount due'],
  },
  {
    key: 'reference',
    label: 'Memo or reference',
    required: false,
    aliases: ['memo', 'reference', 'reference number', 'description', 'bill number', 'ref'],
  },
];

export const QUEUE_FIELDS: FieldDef[] = [
  { key: 'payee', label: 'Payee name', required: true, aliases: ['payee name', 'payee', 'recipient', 'name', 'pay to'] },
  { key: 'amount', label: 'Amount', required: true, aliases: ['amount', 'payment amount', 'total'] },
  {
    key: 'date',
    label: 'Payment date',
    required: true,
    aliases: ['scheduled date', 'payment date', 'date', 'effective date', 'created date', 'process date'],
  },
  {
    key: 'reference',
    label: 'Transaction ID',
    required: false,
    aliases: ['transaction id', 'transaction', 'reference', 'id', 'trace', 'confirmation'],
  },
  { key: 'status', label: 'Status', required: false, aliases: ['status', 'state', 'payment status'] },
];

export const TENANT_FIELDS: FieldDef[] = [
  { key: 'tenant', label: 'Tenant name', required: true, aliases: ['tenant name', 'tenant', 'resident', 'resident name', 'name'] },
  { key: 'unit', label: 'Property or unit', required: false, aliases: ['unit', 'property', 'property unit', 'address', 'lease'] },
  { key: 'amount', label: 'Failed amount', required: false, aliases: ['amount', 'payment amount', 'failed amount', 'total'] },
  { key: 'date', label: 'Due date', required: false, aliases: ['due date', 'date', 'payment date'] },
  { key: 'method', label: 'Payment method', required: false, aliases: ['method', 'payment method', 'payment type'] },
  { key: 'lateFee', label: 'Late fee charged', required: false, aliases: ['late fee', 'late fee charged', 'late fee amount', 'fee'] },
];
