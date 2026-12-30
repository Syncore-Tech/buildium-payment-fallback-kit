import { useState } from 'react';
import { downloadText } from '../browser';
import { Check, Notice, PageHead, SelectField, TextField } from '../components/ui';
import { effectiveDateFor } from '../lib/batches';
import { formatDate, localIso } from '../lib/dates';
import { validateSettings } from '../lib/validate';
import { parseState } from '../state/backup';
import { eraseAll, getState, update, useAppState } from '../state/store';
import type { Settings } from '../types';

export function SettingsPage() {
  const { settings: c, sample } = useAppState();
  const today = localIso();
  const issues = validateSettings(c, today, sample);
  const set = <K extends keyof Settings>(key: K) => (value: Settings[K]) =>
    update((s) => ({ ...s, settings: { ...s.settings, [key]: value } }));
  // Empty fields are not shown as errors here; the bank file page lists what is missing.
  const issuesFor = (key: keyof Settings) => (c[key] === '' ? [] : issues.filter((i) => i.field === key));
  const digits = (key: 'immediateDestination' | 'odfiRouting' | 'offsetRouting') => (v: string) =>
    set(key)(v.replace(/[\s-]/g, ''));
  const compact = (key: 'companyId' | 'immediateOrigin' | 'offsetAccount') => (v: string) => set(key)(v.replace(/\s/g, ''));

  const [restored, setRestored] = useState<{ ok: boolean; text: string } | null>(null);
  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      const next = parseState(new TextDecoder().decode(await file.arrayBuffer()));
      if (!window.confirm('Restore this backup? It replaces everything now in this browser.')) return;
      update(() => next);
      setRestored({ ok: true, text: `Restored ${next.payments.length} payments and ${next.register.length} register entries.` });
    } catch {
      setRestored({ ok: false, text: 'This is not a backup from this app, or it is damaged. Nothing was changed.' });
    }
  };

  const erase = () => {
    if (window.confirm('Erase all payments, files, register entries and settings from this browser? This cannot be undone.')) {
      eraseAll();
    }
  };

  return (
    <>
      <PageHead title="Settings">
        Ask your bank&apos;s ACH or treasury desk for these values. Do not guess them. Changes save as you type.
      </PageHead>

      <section className="panel">
        <h2>Your company</h2>
        <div className="grid">
          <TextField label="Company name" hint="Payees see the first 16 characters." value={c.companyName} onChange={set('companyName')} issues={issuesFor('companyName')} />
          <TextField label="Company ID" hint="Issued by your bank, often 1 plus your EIN." mono maxLength={12} value={c.companyId} onChange={compact('companyId')} issues={issuesFor('companyId')} />
          <TextField label="Phone for notices" type="tel" value={c.contactPhone} onChange={set('contactPhone')} />
          <TextField label="Email for notices" type="email" value={c.contactEmail} onChange={set('contactEmail')} />
        </div>
      </section>

      <section className="panel">
        <h2>Your bank</h2>
        <div className="grid">
          <TextField label="ODFI routing number" hint="The bank that sends your file." mono inputMode="numeric" value={c.odfiRouting} onChange={digits('odfiRouting')} issues={issuesFor('odfiRouting')} />
          <TextField label="Immediate destination" hint="Usually the same routing number." mono inputMode="numeric" value={c.immediateDestination} onChange={digits('immediateDestination')} issues={issuesFor('immediateDestination')} />
          <TextField label="Destination name" hint="Your bank's name." value={c.immediateDestinationName} onChange={set('immediateDestinationName')} issues={issuesFor('immediateDestinationName')} />
          <TextField label="Immediate origin" hint="9 or 10 characters, often your company ID." mono maxLength={12} value={c.immediateOrigin} onChange={compact('immediateOrigin')} issues={issuesFor('immediateOrigin')} />
          <TextField label="Origin name" hint="Leave blank to use your company name." value={c.immediateOriginName} onChange={set('immediateOriginName')} />
          <TextField label="Bank ACH desk phone" hint="Printed on the playbook." type="tel" value={c.bankPhone} onChange={set('bankPhone')} />
          <TextField label="ACH upload cutoff" hint="For example, 3:00 PM." value={c.bankCutoff} onChange={set('bankCutoff')} />
        </div>
      </section>

      <section className="panel">
        <h2>Payments</h2>
        <div className="grid">
          <TextField
            label="Effective date"
            hint={c.effectiveDate ? 'Clear it to use the next banking day.' : `Blank uses the next banking day: ${formatDate(effectiveDateFor(c, today))}.`}
            type="date"
            value={c.effectiveDate}
            onChange={set('effectiveDate')}
            issues={issuesFor('effectiveDate')}
          />
          <SelectField
            label="Entry class for owners"
            hint="Names like LLC or Inc always use CCD. You can change it per payment."
            value={c.ownerSec}
            onChange={set('ownerSec')}
            options={[{ value: 'PPD', label: 'PPD (person)' }, { value: 'CCD', label: 'CCD (business)' }]}
          />
          <SelectField
            label="Entry class for vendors"
            value={c.vendorSec}
            onChange={set('vendorSec')}
            options={[{ value: 'CCD', label: 'CCD (business)' }, { value: 'PPD', label: 'PPD (person)' }]}
          />
          <TextField label="Owner statement text" hint="Up to 10 characters." maxLength={10} value={c.ownerDescription} onChange={set('ownerDescription')} issues={issuesFor('ownerDescription')} />
          <TextField label="Vendor statement text" hint="Up to 10 characters." maxLength={10} value={c.vendorDescription} onChange={set('vendorDescription')} issues={issuesFor('vendorDescription')} />
          <SelectField
            label="Line endings"
            hint="Change this only if your bank rejects the file format."
            value={c.lineEnding}
            onChange={set('lineEnding')}
            options={[{ value: 'crlf', label: 'Windows (CRLF)' }, { value: 'lf', label: 'Unix (LF)' }]}
          />
        </div>
        <Check checked={c.includeAddenda} onChange={set('includeAddenda')}>
          Send the memo with each payment (addenda record)
        </Check>
        <Check checked={c.balanced} onChange={set('balanced')}>
          My bank needs a balanced file: add a debit from our funding account to each batch
        </Check>
        {c.balanced && (
          <div className="grid">
            <TextField label="Funding routing number" mono inputMode="numeric" value={c.offsetRouting} onChange={digits('offsetRouting')} issues={issuesFor('offsetRouting')} />
            <TextField label="Funding account number" mono value={c.offsetAccount} onChange={compact('offsetAccount')} issues={issuesFor('offsetAccount')} />
            <SelectField
              label="Funding account type"
              value={c.offsetAccountType}
              onChange={set('offsetAccountType')}
              options={[{ value: 'checking', label: 'Checking' }, { value: 'savings', label: 'Savings' }]}
            />
          </div>
        )}
      </section>

      <section className="panel">
        <h2>Data in this browser</h2>
        <Notice tone="warn">
          Bank details are stored unencrypted in this browser. Anyone who can use this computer account can read them. Use
          a work computer you trust, and erase the data when the outage is over.
        </Notice>
        <p>
          A backup holds everything, including full bank account numbers. Keep it somewhere secure, and never email it.
        </p>
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={() => downloadText(`payment-kit-backup-${today}.json`, JSON.stringify(getState()), 'application/json')}
          >
            Download backup
          </button>
          <label className="btn file-btn">
            Restore backup
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                void restore(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        {restored && <Notice tone={restored.ok ? 'ok' : 'error'}>{restored.text}</Notice>}
        <button type="button" className="btn danger" onClick={erase}>
          Erase everything
        </button>
      </section>
    </>
  );
}
