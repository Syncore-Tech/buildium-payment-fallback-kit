import { useState } from 'react';
import { copyText } from '../browser';
import { CsvImport } from '../components/CsvImport';
import { Check, Empty, Field, FormPanel, Notice, PageHead, SelectField, Stat, TextField } from '../components/ui';
import { CHECKLIST, TEMPLATES, type Template } from '../content';
import { toTenant } from '../lib/convert';
import { formatDate } from '../lib/dates';
import { TENANT_FIELDS } from '../lib/mapping';
import { formatCents, sumCents } from '../lib/money';
import { fillTemplate, templateValues } from '../lib/templates';
import { SAMPLE_CSV } from '../sample/load';
import { update, useAppState } from '../state/store';
import type { Outage, TenantItem, TenantStatus } from '../types';

export function Cleanup() {
  const s = useAppState();
  const failed = s.tenants.filter((t) => t.amountCents > 0);
  const fees = s.tenants.filter((t) => t.lateFeeCents > 0);
  const openFees = fees.filter((t) => !t.lateFeeReversed);

  return (
    <>
      <PageHead title="Outage cleanup">
        Failed payments, late fees and notices. Work through this after online payments come back.
      </PageHead>
      <dl className="stats">
        <Stat label="Tenants still to pay again" value={failed.filter((t) => t.status !== 'repaid').length} />
        <Stat label="Failed amount open" value={formatCents(sumCents(failed.filter((t) => t.status !== 'repaid')))} />
        <Stat label="Late fees to reverse" value={openFees.length} tone={openFees.length ? 'warn' : undefined} />
        <Stat label="Late fee total" value={formatCents(openFees.reduce((sum, t) => sum + t.lateFeeCents, 0))} />
      </dl>
      <Checklist />
      <Tenants failed={failed} fees={fees} />
      <Notices />
    </>
  );
}

function Checklist() {
  const { checklist } = useAppState();
  return (
    <section>
      <h2>Checklist</h2>
      <div className="columns">
        {CHECKLIST.map(({ phase, items }) => (
          <fieldset key={phase}>
            <legend>{phase}</legend>
            {items.map((i) => (
              <Check
                key={i.id}
                checked={checklist[i.id] ?? false}
                onChange={(v) => update((s) => ({ ...s, checklist: { ...s.checklist, [i.id]: v } }))}
              >
                {i.text}
              </Check>
            ))}
          </fieldset>
        ))}
      </div>
    </section>
  );
}

function Tenants({ failed, fees }: { failed: TenantItem[]; fees: TenantItem[] }) {
  const { tenants } = useAppState();
  const [adding, setAdding] = useState(false);
  const change = (id: string, patch: Partial<TenantItem>) =>
    update((s) => ({ ...s, tenants: s.tenants.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  const remove = (t: TenantItem) => {
    if (window.confirm(`Remove ${t.tenant} from the list?`)) {
      update((s) => ({ ...s, tenants: s.tenants.filter((x) => x.id !== t.id) }));
    }
  };

  return (
    <>
      <section>
        <h2>Failed tenant payments</h2>
        <p>The CSV can list failed payments, late fees, or both. Late fees appear in their own list below.</p>
        <CsvImport
          fields={TENANT_FIELDS}
          needOneOf={['amount', 'lateFee']}
          sampleName="sample-failed-tenant-payments.csv"
          sampleCsv={SAMPLE_CSV.tenants}
          hasExisting={tenants.length > 0}
          onImport={(rows, mode) => {
            const items = rows.map(toTenant);
            const good = items.filter((t) => t !== null);
            const bad = items.flatMap((t, i) => (t ? [] : [i + 1]));
            update((s) => ({ ...s, tenants: mode === 'append' ? [...s.tenants, ...good] : good }));
            return bad.length
              ? `Imported ${good.length} rows. Not imported, because the name is missing, an amount could not be read, or nothing is owed: data rows ${bad.join(', ')}.`
              : `Imported ${good.length} rows.`;
          }}
        />
        <button type="button" className="btn" aria-expanded={adding} onClick={() => setAdding(true)}>
          Add tenant
        </button>
        {adding && <TenantForm onClose={() => setAdding(false)} />}
        {failed.length === 0 ? (
          <Empty>No failed payments listed.</Empty>
        ) : (
          <table className="cards">
            <thead>
              <tr>
                <th scope="col">Tenant</th>
                <th scope="col">Due</th>
                <th scope="col" className="num">
                  Amount
                </th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {failed.map((t) => (
                <tr key={t.id} className={t.status === 'repaid' ? 'muted' : undefined}>
                  <td data-label="Tenant">
                    <strong>{t.tenant}</strong>
                    <span className="sub">{[t.unit, t.method].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td data-label="Due">{formatDate(t.dueDate) || 'No date'}</td>
                  <td data-label="Amount" className="num">
                    {formatCents(t.amountCents)}
                  </td>
                  <td data-label="Status">
                    <select
                      aria-label={`Status for ${t.tenant}`}
                      value={t.status}
                      onChange={(e) => change(t.id, { status: e.target.value as TenantStatus })}
                    >
                      <option value="todo">Not contacted</option>
                      <option value="contacted">Asked to pay again</option>
                      <option value="repaid">Paid</option>
                    </select>
                  </td>
                  <td className="actions">
                    <button type="button" className="btn small" aria-label={`Remove ${t.tenant}`} onClick={() => remove(t)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>Late fees to reverse</h2>
        <p>Reverse each fee in Buildium, then tick it here.</p>
        {fees.length === 0 ? (
          <Empty>No late fees listed. Import a late fee column or add a tenant with a fee.</Empty>
        ) : (
          <table className="cards">
            <thead>
              <tr>
                <th scope="col">Reversed</th>
                <th scope="col">Tenant</th>
                <th scope="col" className="num">
                  Late fee
                </th>
                {fees.some((t) => t.amountCents === 0) && (
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {fees.map((t) => (
                <tr key={t.id} className={t.lateFeeReversed ? 'muted' : undefined}>
                  <td data-label="Reversed">
                    <Check hideLabel checked={t.lateFeeReversed} onChange={(v) => change(t.id, { lateFeeReversed: v })}>
                      Late fee for {t.tenant} reversed
                    </Check>
                  </td>
                  <td data-label="Tenant">
                    <strong>{t.tenant}</strong>
                    <span className="sub">{t.unit}</span>
                  </td>
                  <td data-label="Late fee" className="num">
                    {formatCents(t.lateFeeCents)}
                  </td>
                  {t.amountCents === 0 && (
                    <td className="actions">
                      <button type="button" className="btn small" aria-label={`Remove ${t.tenant}`} onClick={() => remove(t)}>
                        Remove
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function TenantForm({ onClose }: { onClose: () => void }) {
  const [row, setRow] = useState({ tenant: '', unit: '', amount: '', date: '', method: '', lateFee: '' });
  const [error, setError] = useState('');
  const set = (key: keyof typeof row) => (value: string) => setRow({ ...row, [key]: value });

  return (
    <FormPanel
      title="Add a tenant"
      level="h3"
      onSubmit={() => {
        const item = toTenant({ ...row, tenant: row.tenant.trim() });
        if (!item) setError('Enter a tenant name, and a failed amount or late fee like 1250.00.');
        else {
          update((s) => ({ ...s, tenants: [...s.tenants, item] }));
          onClose();
        }
      }}
    >
      <div className="grid">
        <TextField label="Tenant name" value={row.tenant} onChange={set('tenant')} />
        <TextField label="Property or unit" value={row.unit} onChange={set('unit')} />
        <TextField label="Failed amount" hint="Leave blank for a late fee only." mono inputMode="decimal" value={row.amount} onChange={set('amount')} />
        <TextField label="Due date" type="date" value={row.date} onChange={set('date')} />
        <TextField label="Payment method" value={row.method} onChange={set('method')} />
        <TextField label="Late fee charged" mono inputMode="decimal" value={row.lateFee} onChange={set('lateFee')} />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="row">
        <button type="submit" className="btn primary">
          Save tenant
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </FormPanel>
  );
}

function Notices() {
  const s = useAppState();
  const [id, setId] = useState(TEMPLATES[0].id);
  const template = TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
  const values = templateValues(s.settings, s.outage);
  const body = fillTemplate(template.body, values);
  const setOutage = (key: keyof Outage) => (value: string) =>
    update((st) => ({ ...st, outage: { ...st.outage, [key]: value } }));

  return (
    <section>
      <h2>Notices to copy</h2>
      <p>Fill in the outage details once. Every notice uses them, with the contact details from settings.</p>
      <div className="grid">
        <TextField label="Processor name" value={s.outage.processor} onChange={setOutage('processor')} />
        <TextField label="Outage started" type="date" value={s.outage.startDate} onChange={setOutage('startDate')} />
        <TextField label="Payments came back" type="date" value={s.outage.recoveryDate} onChange={setOutage('recoveryDate')} />
        <TextField label="Late fees start again" type="date" value={s.outage.lateFeeDate} onChange={setOutage('lateFeeDate')} />
      </div>
      <SelectField
        label="Notice"
        value={id}
        onChange={setId}
        options={TEMPLATES.map((t) => ({ value: t.id, label: `${t.audience}: ${t.title}` }))}
      />
      {/* The key resets unsaved edits when another notice or a new date is chosen. */}
      <NoticeEditor key={id + body} template={template} body={body} />
    </section>
  );
}

function NoticeEditor({ template, body }: { template: Template; body: string }) {
  const [text, setText] = useState(body);
  const [status, setStatus] = useState('');
  const copy = async (value: string, what: string) =>
    setStatus((await copyText(value)) ? `${what} copied.` : 'Your browser blocked copying. Select the text and copy it.');

  return (
    <div className="panel">
      <p>
        <strong>Subject:</strong> {template.subject}
      </p>
      <Field label="Message">
        {(props) => <textarea {...props} rows={16} value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
      {/\[[a-z ]+\]/.test(text) && <Notice tone="warn">Replace the parts in [brackets] before you send this.</Notice>}
      <div className="row">
        <button type="button" className="btn primary" onClick={() => void copy(text, 'Message')}>
          Copy message
        </button>
        <button type="button" className="btn" onClick={() => void copy(template.subject, 'Subject')}>
          Copy subject
        </button>
        <span role="status">{status}</span>
      </div>
    </div>
  );
}
