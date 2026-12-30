import { useEffect, useRef, useState } from 'react';
import { Notice, PageHead } from '../components/ui';
import { DISCLAIMERS } from '../content';
import { selectPayments } from '../lib/batches';
import { localIso } from '../lib/dates';
import { compareQueue } from '../lib/match';
import { formatCents, sumCents } from '../lib/money';
import { validateSettings } from '../lib/validate';
import { sampleState } from '../sample/load';
import { paymentIssues } from '../state/changes';
import { update, useAppState } from '../state/store';

export function Overview() {
  const s = useAppState();
  const today = localIso();
  const selection = selectPayments(s.payments, paymentIssues(s, today), s.register);
  const settingsLeft = validateSettings(s.settings, today, s.sample).filter((i) => i.severity === 'error').length;
  const openQueue = compareQueue(s.queue, s.register, s.matchWindowDays).filter((r) => !r.item.handled);
  const toCancel = openQueue.filter((r) => r.verdict === 'cancel').length;
  const toReview = openQueue.filter((r) => r.verdict === 'review').length;
  const activeRegister = s.register.filter((r) => r.status !== 'void');
  const tenantsOpen = s.tenants.filter((t) => t.amountCents > 0 && t.status !== 'repaid').length;
  const feesOpen = s.tenants.filter((t) => t.lateFeeCents > 0 && !t.lateFeeReversed).length;
  const isEmpty = s.payments.length + s.register.length + s.queue.length + s.tenants.length + s.files.length === 0;

  // The button that was pressed goes away, so focus moves to the message that replaces it.
  const [loads, setLoads] = useState(0);
  const loadedMessage = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (loads > 0) loadedMessage.current?.focus();
  }, [loads]);

  const loadSample = () => {
    const hasData = !isEmpty || Boolean(s.settings.companyName || s.settings.companyId || s.settings.odfiRouting);
    if (hasData && !window.confirm('Loading sample data replaces everything in this browser. Continue?')) return;
    update(() => sampleState(localIso()));
    setLoads((n) => n + 1);
  };

  const steps = [
    {
      href: '#/settings',
      title: 'Enter your bank settings',
      status: settingsLeft === 0 ? 'Ready' : `${settingsLeft} to fill in`,
      text: 'Company ID, bank routing number and effective date. Your bank gives you these.',
    },
    {
      href: '#/payments',
      title: 'Import owner draws and vendor bills',
      status: s.payments.length ? `${selection.ready.length} ready, ${selection.blocked.length + selection.skipped.length} set aside` : 'No payments yet',
      text: 'Load a CSV, match its columns and fix the rows that are flagged.',
    },
    {
      href: '#/bank-file',
      title: 'Create the bank file',
      status: s.files.length ? `${s.files.length} created` : `${formatCents(sumCents(selection.ready))} ready`,
      text: 'Check the NACHA file line by line, download it and upload it at your own bank.',
    },
    {
      href: '#/register',
      title: 'Record what you paid by hand',
      status: `${activeRegister.length} recorded, ${formatCents(sumCents(activeRegister))}`,
      text: 'Bank files are recorded for you. Add checks, wires and transfers yourself.',
    },
    {
      href: '#/double-check',
      title: 'Catch double payments',
      status: s.queue.length ? `${toCancel} to cancel, ${toReview} to review` : 'After recovery',
      text: 'Compare the processor queue with your register before anything is released.',
    },
    {
      href: '#/cleanup',
      title: 'Clean up after the outage',
      status: s.tenants.length ? `${tenantsOpen} payments, ${feesOpen} late fees open` : 'After recovery',
      text: 'Failed tenant payments, late fees to reverse, and notices ready to copy.',
    },
  ];

  return (
    <>
      <PageHead title="Pay owners and vendors when your processor is down">
        Turn a CSV export into a file your own bank can process, keep track of what you paid by hand, and avoid paying
        twice when the processor comes back.
      </PageHead>
      <p className="advice">
        <strong>Not financial or legal advice.</strong> Test with your bank first.
      </p>
      {s.sample && !isEmpty && (
        <Notice tone="ok">
          <div className="loaded">
            <h2 ref={loadedMessage} tabIndex={-1}>
              Sample data loaded
            </h2>
            <p>
              You have {s.payments.length} payments, {s.queue.length} processor queue items and {s.tenants.length} failed
              tenant payments to try. The bank settings are filled in too.
            </p>
            <div className="row">
              <a className="btn primary" href="#/payments">
                Next: review payments
              </a>
              <a className="btn" href="#/bank-file">
                Go to bank file
              </a>
            </div>
          </div>
        </Notice>
      )}
      {isEmpty && (
        <div className="row">
          <button type="button" className="btn primary" onClick={loadSample}>
            Load sample data
          </button>
          <a className="btn" href="#/settings">
            Start with my own data
          </a>
        </div>
      )}
      <ol className="steps">
        {steps.map((step) => (
          <li key={step.href}>
            <a href={step.href}>
              <span className="step-title">{step.title}</span>
              <span className="step-text">{step.text}</span>
              <span className="step-status">{step.status}</span>
            </a>
          </li>
        ))}
      </ol>
      <section>
        <h2>Before you rely on this</h2>
        <Notice tone="warn">
          <ul>
            {DISCLAIMERS.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </Notice>
      </section>
      <section>
        <h2>Why this exists</h2>
        <p>
          On December 17, 2026, a cyberattack on the processor CSG Forte stopped online payments for Buildium and
          Rentvine. Buildium payments came back on December 23 and card problems were fixed on December 24. Failed
          payments had to be made again. (
          <a href="https://www.hemlane.com/resources/buildium-payments-down-csg-forte-outage/" rel="noreferrer" target="_blank">
            Hemlane
          </a>
          )
        </p>
        <p>
          Rentvine users could export a NACHA file and pay through their own bank, but &ldquo;Buildium has no NACHA
          export&rdquo;. (
          <a href="https://www.peterlohmann.com/blog/forte-outage-ach-payments-property-managers" rel="noreferrer" target="_blank">
            Peter Lohmann
          </a>
          )
        </p>
      </section>
      {!isEmpty && !s.sample && (
        <button type="button" className="btn" onClick={loadSample}>
          Load sample data
        </button>
      )}
    </>
  );
}
