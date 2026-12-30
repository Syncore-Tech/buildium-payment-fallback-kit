import { useMemo, useState } from 'react';
import { downloadText } from '../browser';
import { FilePreview } from '../components/FilePreview';
import { Check, Empty, Issues, Notice, PageHead, SelectField, Stat } from '../components/ui';
import { buildBatches, nachaOptions, nextFileIdModifier, selectPayments } from '../lib/batches';
import { formatDate, localIso } from '../lib/dates';
import { formatCents, sumCents } from '../lib/money';
import { generateNacha } from '../lib/nacha';
import { checkNacha } from '../lib/nachaCheck';
import { validateSettings } from '../lib/validate';
import { paymentIssues, recordFile, setFileStatus } from '../state/changes';
import { update, useAppState } from '../state/store';
import type { StoredFile } from '../types';

function clock(): { on: string; time: string } {
  const now = new Date();
  return { on: localIso(now), time: `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}` };
}

export function BankFile() {
  const s = useAppState();
  const [created, setCreated] = useState(clock);
  const [prenote, setPrenote] = useState(false);
  const [extension, setExtension] = useState<'ach' | 'txt'>('ach');
  /** The exact file text that was confirmed, so any change to the file needs a new confirmation. */
  const [confirmedText, setConfirmedText] = useState('');
  const [justCreated, setJustCreated] = useState('');

  const settingsIssues = validateSettings(s.settings, created.on, s.sample);
  const settingsBroken = settingsIssues.some((i) => i.severity === 'error');
  const issues = useMemo(() => paymentIssues(s, created.on), [s, created.on]);
  const selection = useMemo(() => selectPayments(s.payments, issues, s.register), [s, issues]);
  const suspicious = selection.ready.filter((p) => issues.get(p.id)?.length);

  const built = useMemo(() => {
    if (settingsBroken || selection.ready.length === 0) return null;
    try {
      const modifier = nextFileIdModifier(s.files, created.on);
      const batches = buildBatches(selection.ready, s.settings);
      const options = nachaOptions(s.settings, { ...created, modifier }, prenote);
      const file = generateNacha(batches, options);
      return { file, batches, options, modifier, problems: checkNacha(file.text) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'The file could not be created.' };
    }
  }, [s, created, prenote, selection, settingsBroken]);

  const confirmed = !!built?.file && confirmedText === built.file.text;
  const refresh = () => {
    setCreated(clock());
    setConfirmedText('');
  };

  const create = () => {
    if (!built?.file || !confirmed || built.problems.length > 0) return;
    // A tab left open overnight must not send a file dated yesterday.
    if (localIso() !== created.on) {
      refresh();
      window.alert('The date has changed since this page was opened. The file was rebuilt; please check it again.');
      return;
    }
    const prefix = s.sample ? 'SAMPLE-DO-NOT-UPLOAD-' : '';
    const name = `${prefix}${prenote ? 'prenote' : 'payments'}-${created.on}-${built.modifier}.${extension}`;
    downloadText(name, built.file.text);
    update((st) =>
      recordFile(
        st,
        { name, content: built.file.text, createdOn: created.on, effectiveDate: built.options.effectiveDate, prenote },
        selection.ready,
      ),
    );
    setJustCreated(name);
    refresh();
  };

  return (
    <>
      <PageHead title="Bank file">
        Create a NACHA file from the payments that are ready, then upload it in your own bank&apos;s ACH portal.
      </PageHead>

      {justCreated && (
        <Notice tone="ok">
          <strong>{justCreated} downloaded.</strong> Upload it at your bank, then come back and mark it as accepted below.
          Delete the download when you are done.
        </Notice>
      )}

      {settingsIssues.length > 0 && (
        <Notice tone={settingsBroken ? 'error' : 'warn'}>
          <strong>{settingsBroken ? 'Finish your bank settings first.' : 'Check your bank settings.'}</strong>{' '}
          {!settingsBroken && <a href="#/settings">Open settings</a>}
          <Issues issues={settingsIssues} />
          {settingsBroken && (
            <a className="btn primary notice-action" href="#/settings">
              Open settings
            </a>
          )}
        </Notice>
      )}

      {!settingsBroken && selection.ready.length === 0 && (
        <Empty>
          No payments are ready. <a href="#/payments">Go to payments</a> to import or tick some.
        </Empty>
      )}
      {built?.error && <Notice tone="error">{built.error}</Notice>}

      {built?.file && (
        <>
          <section className="panel">
            <h2>Check the totals</h2>
            <dl className="stats">
              <Stat label={prenote ? 'Accounts to test' : 'Payments'} value={selection.ready.length} />
              <Stat label="Total credits" value={formatCents(built.file.totalCreditCents)} />
              {s.settings.balanced && <Stat label="Total debits" value={formatCents(built.file.totalDebitCents)} />}
              <Stat label="Effective date" value={formatDate(built.options.effectiveDate)} />
              <Stat label="Entry hash" value={<span className="mono">{built.file.entryHash}</span>} />
            </dl>
            {selection.blocked.length + selection.skipped.length > 0 && (
              <Notice tone="warn">
                Left out: {selection.blocked.length} with errors, {selection.skipped.length} not ticked.{' '}
                <a href="#/payments">Review them</a>
              </Notice>
            )}
            {suspicious.length > 0 && !prenote && (
              <Notice tone="warn">
                <strong>These payments are in the file but may already be paid or listed twice.</strong>{' '}
                <a href="#/payments">Untick any you do not want to send</a>
                <ul>
                  {suspicious.map((p) => (
                    <li key={p.id}>
                      {p.payee}, {formatCents(p.amountCents ?? 0)}: {issues.get(p.id)?.map((i) => i.message).join('. ')}
                    </li>
                  ))}
                </ul>
              </Notice>
            )}
            <table className="cards">
              <thead>
                <tr>
                  <th scope="col">Batch</th>
                  <th scope="col">Entry class</th>
                  <th scope="col">Statement text</th>
                  <th scope="col" className="num">
                    Payments
                  </th>
                  <th scope="col" className="num">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {built.batches.map((b, i) => (
                  <tr key={i}>
                    <td data-label="Batch">{i + 1}</td>
                    <td data-label="Entry class">{b.sec === 'PPD' ? 'PPD (people)' : 'CCD (businesses)'}</td>
                    <td data-label="Statement text">{b.description}</td>
                    <td data-label="Payments" className="num">
                      {b.entries.length}
                    </td>
                    <td data-label="Total" className="num">
                      {prenote ? '$0.00' : formatCents(sumCents(b.entries))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Check
              checked={prenote}
              onChange={setPrenote}
            >
              Make a prenote file: $0 test entries that check account details and move no money
            </Check>
            {prenote && (
              <p className="hint">
                Ask your bank how long to wait after a prenote before you send real payments. It is usually a few banking
                days. Prenotes are not added to the register.
              </p>
            )}
          </section>

          <section className="panel">
            <h2>Preview</h2>
            {built.problems.length === 0 ? (
              <Notice tone="ok">
                File check passed: record lengths, counts, entry hash, totals and padding agree. Your bank may have extra
                rules.
              </Notice>
            ) : (
              <Notice tone="error">
                <strong>The file check failed, so it cannot be downloaded.</strong>
                <ul>
                  {built.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </Notice>
            )}
            <FilePreview lines={built.file.lines} />
          </section>

          <section className="panel">
            <h2>Download</h2>
            <SelectField
              label="File type"
              hint="The contents are the same. Use the one your bank asks for."
              value={extension}
              onChange={setExtension}
              options={[
                { value: 'ach', label: '.ach' },
                { value: 'txt', label: '.txt' },
              ]}
            />
            <Check checked={confirmed} onChange={(v) => setConfirmedText(v ? built.file.text : '')}>
              I compared the payees and total with my records, and I have tested this format with my bank or will send a
              test first.
            </Check>
            {!prenote && (
              <p className="hint">
                Downloading adds these payments to the register, so they cannot be put in a second file by mistake.
              </p>
            )}
            <button type="button" className="btn primary" disabled={!confirmed || built.problems.length > 0} onClick={create}>
              {prenote ? 'Download prenote file' : `Download file for ${formatCents(built.file.totalCreditCents)}`}
            </button>
          </section>
        </>
      )}

      <section>
        <h2>Files you created</h2>
        {s.files.length === 0 ? <Empty>No files yet.</Empty> : s.files.map((f) => <FileRow key={f.id} file={f} />)}
      </section>
    </>
  );
}

function FileRow({ file }: { file: StoredFile }) {
  const { register } = useAppState();
  const entries = register.filter((r) => r.fileId === file.id);
  const waiting = entries.some((r) => r.status === 'prepared');
  const status = file.prenote
    ? 'Prenote'
    : waiting
      ? 'Waiting for your bank'
      : entries.some((r) => r.status === 'sent')
        ? 'Accepted by bank'
        : 'Not used';

  const discard = () => {
    if (window.confirm('Only do this if the bank did not process the file. Its payments become available again.')) {
      update((s) => setFileStatus(s, file.id, 'void'));
    }
  };
  const removeCopy = () => {
    if (window.confirm('Delete the stored copy? The register keeps the payments, but you cannot download this file again.')) {
      update((s) => ({ ...s, files: s.files.map((f) => (f.id === file.id ? { ...f, content: '' } : f)) }));
    }
  };

  return (
    <article className="file-row">
      <div>
        <strong className="file-name">{file.name}</strong>
        <span className="sub">
          {file.count} {file.count === 1 ? 'entry' : 'entries'}, {formatCents(file.totalCents)}, effective{' '}
          {formatDate(file.effectiveDate)}. {status}.
        </span>
      </div>
      <div className="row">
        {waiting && (
          <>
            <button type="button" className="btn small" onClick={() => update((s) => setFileStatus(s, file.id, 'sent'))}>
              Bank accepted it
            </button>
            <button type="button" className="btn small" onClick={discard}>
              Not used
            </button>
          </>
        )}
        {file.content ? (
          <>
            {/* Voided payments can go in a new file, so a file that still contains them must not be sent. */}
            {entries.every((r) => r.status !== 'void') && (
              <button type="button" className="btn small" onClick={() => downloadText(file.name, file.content)}>
                Download again
              </button>
            )}
            <button type="button" className="btn small" onClick={removeCopy}>
              Delete stored copy
            </button>
          </>
        ) : (
          <span className="sub">Stored copy deleted</span>
        )}
      </div>
    </article>
  );
}
