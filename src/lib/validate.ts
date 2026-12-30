import type { IsoDate, Issue, Payment, RegisterEntry, Settings } from '../types';
import { routingProblem } from './aba';
import { diffDays, formatDate, isBankingDay, isIsoDate } from './dates';
import { payeeKey } from './match';
import { formatCents } from './money';
import { MAX_ENTRY_CENTS, toAchText } from './nacha';

export function accountProblem(account: string): string | null {
  if (!account) return 'Account number is missing';
  if (/^\d+(\.\d+)?E\+?\d+$/i.test(account)) {
    return 'A spreadsheet rounded this account number. Get the original; the lost digits cannot be recovered';
  }
  if (!/^[0-9A-Za-z-]+$/.test(account)) return 'Account number has characters banks do not accept';
  if (account.length > 17) return 'Account number is longer than 17 characters';
  if (account.length < 4) return 'Account number is too short';
  if (/^0+$/.test(account)) return 'Account number is all zeros';
  return null;
}

export interface PaymentContext {
  register: RegisterEntry[];
  windowDays: number;
  today: IsoDate;
  /** Sample routing numbers are accepted only while the sample data is loaded. */
  allowSample: boolean;
}

/** The register entry that already covers this payment, if any. */
export function registerEntryFor(payment: Payment, register: RegisterEntry[]): RegisterEntry | undefined {
  return register.find((r) => r.status !== 'void' && r.paymentId === payment.id);
}

export function validatePayments(payments: Payment[], ctx: PaymentContext): Map<string, Issue[]> {
  const byPayee = new Map<string, Payment[]>();
  const byAccount = new Map<string, Payment[]>();
  const add = (map: Map<string, Payment[]>, key: string, p: Payment) => {
    const group = map.get(key);
    if (group) group.push(p);
    else map.set(key, [p]);
  };
  const payeeGroup = (p: Payment) => `${payeeKey(p.payee)}|${p.amountCents}`;
  const accountGroup = (p: Payment) => `${p.routing}|${p.account}|${p.amountCents}`;
  for (const p of payments) {
    if (!p.amountCents) continue;
    if (payeeKey(p.payee)) add(byPayee, payeeGroup(p), p);
    if (p.routing && p.account) add(byAccount, accountGroup(p), p);
  }
  const paid = ctx.register
    .filter((r) => r.status !== 'void' && Math.abs(diffDays(r.date, ctx.today)) <= ctx.windowDays)
    .map((r) => ({ entry: r, key: `${payeeKey(r.payee)}|${r.amountCents}` }));

  return new Map(
    payments.map((p) => {
      const issues: Issue[] = [];
      const error = (field: string, message: string) => issues.push({ code: field, severity: 'error', field, message });
      const warn = (code: string, message: string) => issues.push({ code, severity: 'warning', message });

      if (!p.payee.trim()) error('payee', 'Payee name is missing');
      else if (!toAchText(p.payee)) error('payee', 'Payee name needs plain letters or numbers');
      if (!p.kind) error('kind', 'Choose owner or vendor');
      const routing = routingProblem(p.routing, ctx.allowSample);
      if (routing) error('routing', routing);
      const account = accountProblem(p.account);
      if (account) error('account', account);
      if (!p.accountType) error('accountType', 'Choose checking or savings');

      if (p.amountCents === null) {
        error('amount', p.amountRaw ? `Amount "${p.amountRaw}" could not be read` : 'Amount is missing');
      } else if (p.amountCents === 0) error('amount', 'Amount is zero');
      else if (p.amountCents < 0) error('amount', 'Amount is negative');
      else if (p.amountCents > MAX_ENTRY_CENTS) error('amount', 'Amount is over the ACH limit of $99,999,999.99');

      const twins = new Set([...(byPayee.get(payeeGroup(p)) ?? []), ...(byAccount.get(accountGroup(p)) ?? [])]);
      if (twins.size > 1) {
        const isFirst = payments.find((other) => twins.has(other)) === p;
        warn(
          isFirst ? 'duplicate' : 'duplicate-repeat',
          `Possible duplicate: ${twins.size} rows for ${formatCents(p.amountCents ?? 0)} to the same payee or account`,
        );
      }
      if (!registerEntryFor(p, ctx.register)) {
        const prior = paid.find((r) => r.key === payeeGroup(p));
        if (prior) {
          warn('already-paid', `Same payee and amount is in the register for ${formatDate(prior.entry.date)}`);
        }
      }
      return [p.id, issues];
    }),
  );
}

export const hasErrors = (issues: Issue[] | undefined): boolean => (issues ?? []).some((i) => i.severity === 'error');

/** Rows that are safe to pre-select after an import. The user can still tick the others. */
export function includeByDefault(issues: Issue[]): boolean {
  return !hasErrors(issues) && !issues.some((i) => i.code === 'duplicate-repeat' || i.code === 'already-paid');
}

export function validateSettings(s: Settings, today: IsoDate, allowSample: boolean): Issue[] {
  const issues: Issue[] = [];
  const error = (field: keyof Settings, message: string) => issues.push({ code: field, severity: 'error', field, message });
  const warn = (field: keyof Settings, message: string) => issues.push({ code: field, severity: 'warning', field, message });

  if (!toAchText(s.companyName)) error('companyName', 'Company name is missing');
  if (!s.companyId) error('companyId', 'Company ID is missing');
  else if (!/^[0-9A-Z]{1,10}$/i.test(s.companyId)) error('companyId', 'Company ID must be 1 to 10 letters or digits, no dashes');
  else if (s.companyId.length < 10) warn('companyId', 'Most banks issue a 10-character company ID. Check yours');

  const destination = routingProblem(s.immediateDestination, allowSample);
  if (destination) error('immediateDestination', `Immediate destination: ${destination}`);
  if (!toAchText(s.immediateDestinationName)) error('immediateDestinationName', 'Bank name is missing');
  if (!s.immediateOrigin) error('immediateOrigin', 'Immediate origin is missing');
  else if (!/^[0-9A-Z]{9,10}$/i.test(s.immediateOrigin)) {
    error('immediateOrigin', 'Immediate origin must be 9 or 10 letters or digits, no dashes');
  }
  const odfi = routingProblem(s.odfiRouting, allowSample);
  if (odfi) error('odfiRouting', `ODFI: ${odfi}`);
  if (!toAchText(s.ownerDescription)) error('ownerDescription', 'Owner statement description is missing');
  if (!toAchText(s.vendorDescription)) error('vendorDescription', 'Vendor statement description is missing');

  if (s.effectiveDate) {
    if (!isIsoDate(s.effectiveDate)) error('effectiveDate', 'Effective date is not valid');
    else if (s.effectiveDate < today) error('effectiveDate', 'Effective date is in the past');
    else if (s.effectiveDate === today) {
      warn('effectiveDate', 'Effective date is today. Same-day ACH needs your bank to agree; otherwise use the next banking day');
    } else if (!isBankingDay(s.effectiveDate)) {
      warn('effectiveDate', 'Effective date is a weekend or bank holiday; the bank will move it to the next banking day');
    }
  }
  if (s.balanced) {
    const routing = routingProblem(s.offsetRouting, allowSample);
    if (routing) error('offsetRouting', `Funding account: ${routing}`);
    const account = accountProblem(s.offsetAccount);
    if (account) error('offsetAccount', `Funding account: ${account}`);
  }
  return issues;
}
