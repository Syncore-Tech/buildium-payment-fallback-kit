import { useState } from 'react';
import { localIso } from '../lib/dates';
import { centsToInput, parseCents } from '../lib/money';
import type { IsoDate, Kind, PayMethod } from '../types';
import { FormPanel, Notice, SelectField, TextField } from './ui';

export const METHOD_LABELS: Record<PayMethod, string> = {
  nacha: 'Bank file',
  check: 'Check',
  transfer: 'Bank transfer',
  wire: 'Wire',
  cash: 'Cash',
  other: 'Other',
};

export interface ManualDetails {
  payee: string;
  kind: Kind;
  amountCents: number;
  method: PayMethod;
  date: IsoDate;
  reference: string;
}

/** Records a payment made outside the app. When it covers a listed payment, payee and amount are fixed. */
export function ManualForm({
  fixed,
  onSave,
  onCancel,
}: {
  fixed?: { payee: string; amountCents: number };
  onSave: (d: ManualDetails) => void;
  onCancel: () => void;
}) {
  const [payee, setPayee] = useState(fixed?.payee ?? '');
  const [kind, setKind] = useState<Kind>('owner');
  const [amount, setAmount] = useState(fixed ? centsToInput(fixed.amountCents) : '');
  const [method, setMethod] = useState<PayMethod>('check');
  const [date, setDate] = useState(localIso());
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');

  return (
    <FormPanel
      title={fixed ? `Record payment to ${fixed.payee}, $${centsToInput(fixed.amountCents)}` : 'Record a manual payment'}
      onSubmit={() => {
        const amountCents = fixed?.amountCents ?? parseCents(amount);
        if (!payee.trim()) setError('Enter the payee name.');
        else if (!amountCents || amountCents < 0) setError('Enter an amount above zero, like 1250.00.');
        else if (!date) setError('Enter the payment date.');
        else onSave({ payee: payee.trim(), kind, amountCents, method, date, reference: reference.trim() });
      }}
    >
      <div className="grid">
        {!fixed && (
          <>
            <TextField label="Payee name" hint="Spell it the way Buildium does." value={payee} onChange={setPayee} />
            <SelectField
              label="Owner or vendor"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'owner', label: 'Owner' },
                { value: 'vendor', label: 'Vendor' },
              ]}
            />
            <TextField label="Amount" mono inputMode="decimal" value={amount} onChange={setAmount} />
          </>
        )}
        <SelectField
          label="How you paid"
          value={method}
          onChange={setMethod}
          options={(['check', 'transfer', 'wire', 'cash', 'other'] as const).map((m) => ({ value: m, label: METHOD_LABELS[m] }))}
        />
        <TextField label="Payment date" type="date" value={date} onChange={setDate} />
        <TextField label="Check or confirmation number" value={reference} onChange={setReference} />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="row">
        <button type="submit" className="btn primary">
          Record payment
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </FormPanel>
  );
}
