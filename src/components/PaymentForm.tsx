import { useState } from 'react';
import { centsToInput, parseCents } from '../lib/money';
import type { Issue, Payment } from '../types';
import { FormPanel, SelectField, TextField } from './ui';

export function PaymentForm({
  payment,
  title,
  check,
  onSave,
  onCancel,
  onRemove,
}: {
  payment: Payment;
  title: string;
  /** Problems to show beside each field while editing. */
  check?: (p: Payment) => Issue[];
  onSave: (p: Payment) => void;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const [draft, setDraft] = useState(payment);
  const [amount, setAmount] = useState(payment.amountCents === null ? payment.amountRaw : centsToInput(payment.amountCents));
  const set = (change: Partial<Payment>) => setDraft({ ...draft, ...change });

  const cleaned: Payment = {
    ...draft,
    payee: draft.payee.trim(),
    routing: draft.routing.replace(/[\s-]/g, ''),
    account: draft.account.replace(/\s/g, ''),
    amountCents: parseCents(amount),
    amountRaw: amount,
  };
  const problems = check?.(cleaned) ?? [];
  const issuesFor = (field: string) => problems.filter((i) => i.field === field);

  return (
    <FormPanel title={title} onSubmit={() => onSave(cleaned)}>
      <div className="grid">
        <TextField label="Payee name" value={draft.payee} onChange={(payee) => set({ payee })} issues={issuesFor('payee')} />
        <SelectField
          label="Owner or vendor"
          value={draft.kind}
          onChange={(kind) => set({ kind })}
          issues={issuesFor('kind')}
          options={[
            { value: '', label: 'Choose' },
            { value: 'owner', label: 'Owner' },
            { value: 'vendor', label: 'Vendor' },
          ]}
        />
        <TextField
          label="Routing number"
          mono
          inputMode="numeric"
          value={draft.routing}
          onChange={(routing) => set({ routing })}
          issues={issuesFor('routing')}
        />
        <TextField
          label="Account number"
          mono
          value={draft.account}
          onChange={(account) => set({ account })}
          issues={issuesFor('account')}
        />
        <SelectField
          label="Account type"
          value={draft.accountType}
          onChange={(accountType) => set({ accountType })}
          issues={issuesFor('accountType')}
          options={[
            { value: '', label: 'Choose' },
            { value: 'checking', label: 'Checking' },
            { value: 'savings', label: 'Savings' },
          ]}
        />
        <TextField label="Amount" mono inputMode="decimal" value={amount} onChange={setAmount} issues={issuesFor('amount')} />
        <TextField label="Memo or reference" value={draft.reference} onChange={(reference) => set({ reference })} />
        <SelectField
          label="Entry class"
          hint="PPD for a person's account, CCD for a business account."
          value={draft.sec}
          onChange={(sec) => set({ sec })}
          options={[
            { value: '', label: 'Choose for me' },
            { value: 'PPD', label: 'PPD (person)' },
            { value: 'CCD', label: 'CCD (business)' },
          ]}
        />
      </div>
      <div className="row">
        <button type="submit" className="btn primary">
          Save payment
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        {onRemove && (
          <button type="button" className="btn danger" onClick={onRemove}>
            Remove payment
          </button>
        )}
      </div>
    </FormPanel>
  );
}
