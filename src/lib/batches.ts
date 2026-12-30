import type { IsoDate, Issue, Payment, RegisterEntry, Sec, Settings, StoredFile } from '../types';
import { nextBankingDay } from './dates';
import type { NachaBatch, NachaOptions } from './nacha';
import { hasErrors, registerEntryFor } from './validate';

const BUSINESS = /\b(llc|l\.l\.c|inc|corp|corporation|company|co|ltd|lp|llp|partners|partnership|holdings|properties|services)\b/i;

/** PPD is for people, CCD for businesses. A business-looking name always gets CCD unless overridden. */
export function secFor(p: Payment, s: Settings): Sec {
  if (p.sec) return p.sec;
  if (BUSINESS.test(p.payee)) return 'CCD';
  return p.kind === 'vendor' ? s.vendorSec : s.ownerSec;
}

export interface Selection {
  ready: Payment[];
  /** Ticked, but has errors. */
  blocked: Payment[];
  /** Already covered by a register entry. */
  recorded: Payment[];
  /** Not ticked. */
  skipped: Payment[];
}

export function selectPayments(payments: Payment[], issues: Map<string, Issue[]>, register: RegisterEntry[]): Selection {
  const result: Selection = { ready: [], blocked: [], recorded: [], skipped: [] };
  for (const p of payments) {
    if (registerEntryFor(p, register)) result.recorded.push(p);
    else if (!p.include) result.skipped.push(p);
    else if (hasErrors(issues.get(p.id))) result.blocked.push(p);
    else result.ready.push(p);
  }
  return result;
}

/** One batch per payee kind and entry class, because both are set in the batch header. */
export function buildBatches(payments: Payment[], s: Settings): NachaBatch[] {
  const batches: NachaBatch[] = [];
  for (const kind of ['owner', 'vendor'] as const) {
    for (const sec of ['PPD', 'CCD'] as const) {
      const group = payments.filter((p) => p.kind === kind && secFor(p, s) === sec);
      if (group.length === 0) continue;
      batches.push({
        sec,
        description: kind === 'owner' ? s.ownerDescription : s.vendorDescription,
        entries: group.map((p) => ({
          name: p.payee,
          routing: p.routing,
          account: p.account,
          accountType: p.accountType || 'checking',
          amountCents: p.amountCents ?? 0,
          idNumber: p.reference,
          addenda: s.includeAddenda ? p.reference : undefined,
        })),
      });
    }
  }
  return batches;
}

export const effectiveDateFor = (s: Settings, today: IsoDate): IsoDate => s.effectiveDate || nextBankingDay(today);

/** Banks reject a second file on the same day with the same modifier, so count up: A-Z, then 0-9. */
export function nextFileIdModifier(files: StoredFile[], today: IsoDate): string {
  const sequence = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const used = files.filter((f) => f.createdOn === today).length;
  if (used >= sequence.length) throw new Error('36 files were already created today, the most the ACH format allows');
  return sequence[used];
}

export function nachaOptions(
  s: Settings,
  created: { on: IsoDate; time: string; modifier: string },
  prenote: boolean,
): NachaOptions {
  return {
    companyName: s.companyName,
    companyId: s.companyId,
    immediateDestination: s.immediateDestination,
    immediateDestinationName: s.immediateDestinationName,
    immediateOrigin: s.immediateOrigin,
    immediateOriginName: s.immediateOriginName,
    odfiRouting: s.odfiRouting,
    effectiveDate: effectiveDateFor(s, created.on),
    createdOn: created.on,
    createdTime: created.time,
    fileIdModifier: created.modifier,
    prenote,
    offset: s.balanced
      ? { routing: s.offsetRouting, account: s.offsetAccount, accountType: s.offsetAccountType }
      : undefined,
    lineEnding: s.lineEnding === 'lf' ? '\n' : '\r\n',
  };
}
