import { useEffect, useRef, useState } from 'react';
import { Notice } from './components/ui';
import { config, initialState } from './config';
import { BankFile } from './pages/BankFile';
import { Cleanup } from './pages/Cleanup';
import { DoubleCheck } from './pages/DoubleCheck';
import { Overview } from './pages/Overview';
import { Payments } from './pages/Payments';
import { Playbook } from './pages/Playbook';
import { Register } from './pages/Register';
import { SettingsPage } from './pages/SettingsPage';
import { update, useAppState, useSaveError } from './state/store';

const PAGES = [
  { path: '', label: 'Overview', Page: Overview },
  { path: 'settings', label: 'Settings', Page: SettingsPage },
  { path: 'payments', label: 'Payments', Page: Payments },
  { path: 'bank-file', label: 'Bank file', Page: BankFile },
  { path: 'register', label: 'Register', Page: Register },
  { path: 'double-check', label: 'Double payments', Page: DoubleCheck },
  { path: 'cleanup', label: 'Cleanup', Page: Cleanup },
  { path: 'playbook', label: 'Playbook', Page: Playbook },
];

const currentPath = () => window.location.hash.replace(/^#\/?/, '');

export function App() {
  const [path, setPath] = useState(currentPath);
  const { sample } = useAppState();
  const saveError = useSaveError();
  const [menuOpen, setMenuOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const active = PAGES.find((p) => p.path === path) ?? PAGES[0];

  useEffect(() => {
    const onHash = () => {
      setPath(currentPath());
      setMenuOpen(false);
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.title = `${active.label} · ${config.appName}`;
  }, [active]);

  const clearSample = () => {
    if (window.confirm('Clear the sample data? Anything you added while it was loaded is cleared too.')) {
      update(() => initialState());
    }
  };

  return (
    <div className="shell">
      {/* A button, not a link: the address hash is used for pages. */}
      <button type="button" className="btn skip" onClick={() => main.current?.focus()}>
        Skip to content
      </button>
      <header
        className="side"
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !menuOpen) return;
          setMenuOpen(false);
          menuButton.current?.focus();
        }}
      >
        <a className="brand" href="#/">
          <span className="brand-main">Payment Fallback Kit</span>
          <span className="brand-sub">for offices that use Buildium</span>
        </a>
        {/* Shown on small screens only; wide screens always show the full list. */}
        <button
          ref={menuButton}
          type="button"
          className="menu-btn"
          aria-expanded={menuOpen}
          aria-controls="main-nav"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          Menu
        </button>
        <nav id="main-nav" className={menuOpen ? 'nav open' : 'nav'} aria-label="Main">
          {PAGES.map((p) => (
            <a
              key={p.path}
              href={`#/${p.path}`}
              aria-current={p === active ? 'page' : undefined}
              // Choosing the page you are already on does not change the hash.
              onClick={() => setMenuOpen(false)}
            >
              {p.label}
            </a>
          ))}
        </nav>
        <p className="side-note">Everything stays in this browser. Not affiliated with or endorsed by Buildium.</p>
      </header>
      <main ref={main} tabIndex={-1}>
        {sample && (
          <div className="sample-bar" role="status">
            <span>
              <strong>Sample data.</strong> All names, accounts and routing numbers are made up. Do not upload these files.
            </span>
            <button type="button" className="btn small" onClick={clearSample}>
              Clear sample data
            </button>
          </div>
        )}
        {saveError && <Notice tone="error">{saveError}</Notice>}
        <active.Page />
        <footer className="disclaimer">
          <strong>Not financial or legal advice.</strong> Test with your bank first. You are responsible for every entry.
          Files contain bank details; handle them carefully. Not affiliated with or endorsed by Buildium.
        </footer>
      </main>
    </div>
  );
}
