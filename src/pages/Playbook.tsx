import { PageHead } from '../components/ui';
import { PLAYBOOK } from '../content';
import { useAppState } from '../state/store';

export function Playbook() {
  const { settings: c, outage } = useAppState();
  const contacts: [string, string][] = [
    ['Our bank', c.immediateDestinationName],
    ['Bank ACH desk', c.bankPhone],
    ['ACH upload cutoff', c.bankCutoff],
    ['Payment processor', outage.processor],
    ['Buildium support', ''],
    ['Who approves files', ''],
  ];

  return (
    <>
      <div className="no-print">
        <PageHead title="Downtime playbook">
          One page to print and keep by the desk. It has no account numbers. Blank lines are for handwriting.
        </PageHead>
        <button type="button" className="btn primary" onClick={() => window.print()}>
          Print playbook
        </button>
      </div>
      <article className="sheet">
        <header>
          <h2>Payment processor downtime playbook</h2>
          <p>{c.companyName || 'Company: ____________________'}</p>
        </header>
        <dl className="contacts">
          {contacts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || <span className="write-in" aria-label="blank" />}</dd>
            </div>
          ))}
        </dl>
        <div className="sheet-grid">
          {PLAYBOOK.map((part) => (
            <section key={part.title}>
              <h3>{part.title}</h3>
              <ul>
                {part.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <footer>
          Not financial or legal advice. Test with your bank first. You are responsible for every entry. Not affiliated
          with or endorsed by Buildium.
        </footer>
      </article>
    </>
  );
}
