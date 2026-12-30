import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { config } from './config';
import { checkNacha } from './lib/nachaCheck';
import { eraseAll, getState, update } from './state/store';

let downloaded: Blob[] = [];

beforeEach(() => {
  eraseAll();
  downloaded = [];
  window.location.hash = '';
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.confirm = vi.fn(() => true);
  URL.createObjectURL = vi.fn((b: Blob) => `blob:${downloaded.push(b)}`) as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn();
  HTMLAnchorElement.prototype.click = vi.fn();
});
afterEach(cleanup);

function go(path: string) {
  act(() => {
    window.location.hash = `#/${path}`;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

it('goes from sample data to a downloaded file, a register and a cancel list', async () => {
  render(<App />);
  expect(screen.getByText(/not affiliated with or endorsed by Buildium\.$/, { selector: 'li' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  expect(screen.getByText('Sample data.')).toBeTruthy();

  go('bank-file');
  const download = () => screen.getByRole<HTMLButtonElement>('button', { name: /^Download file for/ });
  expect(download().disabled).toBe(true);
  expect(screen.queryByText(/9900100100/)).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: /I compared the payees/ }));
  fireEvent.click(download());

  expect(downloaded).toHaveLength(1);
  expect(checkNacha(await downloaded[0].text())).toEqual([]);
  expect(getState().files[0].name).toMatch(/^SAMPLE-DO-NOT-UPLOAD-payments-.*-A\.ach$/);
  expect(screen.getByText(/No payments are ready/)).toBeTruthy();

  go('register');
  expect(screen.getAllByText('In a file, not confirmed')).toHaveLength(29);

  go('double-check');
  const first = screen.getAllByRole('table')[0];
  expect(within(first).getAllByRole('checkbox').length).toBeGreaterThan(25);

  // Saved to this browser only.
  expect(JSON.parse(localStorage.getItem(config.storageKey)!).register).toHaveLength(33);
});

it('warns on the bank file page about a possible duplicate, and asks again after a change', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  go('bank-file');
  const confirm = () => screen.getByRole<HTMLInputElement>('checkbox', { name: /I compared the payees/ });
  // The sample has one duplicate bill; its first row is ticked.
  expect(screen.getByText(/may already be paid or listed twice/)).toBeTruthy();
  fireEvent.click(confirm());
  expect(confirm().checked).toBe(true);
  act(() => update((s) => ({ ...s, payments: s.payments.map((p, i) => (i === 0 ? { ...p, amountCents: 1 } : p)) })));
  expect(confirm().checked).toBe(false);
});

it('does not offer a file again once one of its payments is void', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  go('bank-file');
  fireEvent.click(screen.getByRole('checkbox', { name: /I compared the payees/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Download file for/ }));
  expect(screen.getByRole('button', { name: 'Download again' })).toBeTruthy();
  go('register');
  fireEvent.click(screen.getByRole('button', { name: 'Void Dana Hartwell' }));
  go('bank-file');
  expect(screen.queryByRole('button', { name: 'Download again' })).toBeNull();
});

it('moves focus into the edit form, shows what is wrong there, and returns focus on cancel', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  go('payments');
  const edit = screen.getByRole('button', { name: 'Edit Beatrix Colloway' });
  edit.focus();
  fireEvent.click(edit);
  const form = screen.getByRole('form', { name: 'Edit Beatrix Colloway' });
  expect(document.activeElement?.textContent).toBe('Edit Beatrix Colloway');
  expect(within(form).getByText(/fails the ABA checksum/)).toBeTruthy();
  fireEvent.change(within(form).getByLabelText('Routing number'), { target: { value: '990004404' } });
  expect(within(form).queryByText(/fails the ABA checksum/)).toBeNull();
  fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
  expect(document.activeElement).toBe(edit);
});

it('makes a one-payment test file after unticking all, and removes a payment', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  go('payments');
  fireEvent.click(screen.getByRole('button', { name: 'Untick all' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Include Dana Hartwell' }));
  const edit = screen.getByRole('button', { name: 'Edit Tobias Fenwick' });
  edit.focus();
  fireEvent.click(edit);
  fireEvent.click(screen.getByRole('button', { name: 'Remove payment' }));
  expect(getState().payments.some((p) => p.payee === 'Tobias Fenwick')).toBe(false);
  expect(document.activeElement).toBe(screen.getByRole('main'));
  go('bank-file');
  expect(screen.getByRole('button', { name: 'Download file for $2,450.00' })).toBeTruthy();
});

it('warns before cancelling against an unconfirmed bank file, and counts down reviews', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  go('double-check');
  const warning = () => screen.queryByText(/in a bank file you have not/);
  const reviews = () => screen.getByText('To review').nextElementSibling?.textContent;
  expect(warning()).toBeNull();
  expect(reviews()).toBe('1');
  fireEvent.click(screen.getByRole('checkbox', { name: 'CEDAR POINT LANDSC is dealt with' }));
  expect(reviews()).toBe('0');

  go('bank-file');
  fireEvent.click(screen.getByRole('checkbox', { name: /I compared the payees/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Download file for/ }));
  go('double-check');
  expect(warning()).toBeTruthy();
  go('bank-file');
  fireEvent.click(screen.getByRole('button', { name: 'Bank accepted it' }));
  go('double-check');
  expect(warning()).toBeNull();
});

it('opens every page empty and with sample data', () => {
  render(<App />);
  const paths = ['settings', 'payments', 'bank-file', 'register', 'double-check', 'cleanup', 'playbook'];
  const visit = () => {
    for (const p of paths) {
      go(p);
      expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    }
  };
  visit();
  go('');
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  visit();
});

it('opens a full menu, and closes it on Escape or when a page is chosen', async () => {
  render(<App />);
  const menu = screen.getByRole('button', { name: 'Menu' });
  const nav = screen.getByRole('navigation', { name: 'Main' });
  const isOpen = () => {
    expect(nav.classList.contains('open')).toBe(menu.getAttribute('aria-expanded') === 'true');
    return nav.classList.contains('open');
  };
  expect(menu.getAttribute('aria-controls')).toBe(nav.id);
  expect(isOpen()).toBe(false);
  expect(within(nav).getAllByRole('link')).toHaveLength(8);

  fireEvent.click(menu);
  expect(isOpen()).toBe(true);
  const overview = within(nav).getByRole('link', { name: 'Overview' });
  overview.focus();
  fireEvent.keyDown(overview, { key: 'Escape' });
  expect(isOpen()).toBe(false);
  expect(document.activeElement).toBe(menu);

  // The current page: the address does not change.
  fireEvent.click(menu);
  fireEvent.click(overview);
  expect(isOpen()).toBe(false);
  // jsdom follows links on a later tick; let it finish so it cannot reach the next test.
  await act(() => new Promise<void>((done) => setTimeout(done, 0)));

  fireEvent.click(menu);
  go('cleanup');
  expect(isOpen()).toBe(false);
});

it('shows "Not financial or legal advice" on every page, and near the top of the overview', () => {
  render(<App />);
  for (const p of ['', 'settings', 'payments', 'bank-file', 'register', 'double-check', 'cleanup', 'playbook']) {
    go(p);
    expect(document.querySelector('.disclaimer strong')?.textContent).toBe('Not financial or legal advice.');
  }
  go('');
  const top = document.querySelector('.advice')!;
  expect(top.textContent).toContain('Not financial or legal advice');
  expect(top.compareDocumentPosition(document.querySelector('.steps')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

it('confirms that sample data was loaded and offers the next step', () => {
  render(<App />);
  expect(screen.queryByText('Sample data loaded')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  const heading = screen.getByRole('heading', { name: 'Sample data loaded' });
  expect(document.activeElement).toBe(heading);
  expect(heading.closest('[role="status"]')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Next: review payments' }).getAttribute('href')).toBe('#/payments');
  fireEvent.click(screen.getByRole('button', { name: 'Clear sample data' }));
  expect(screen.queryByText('Sample data loaded')).toBeNull();
  // Loading it a second time moves focus again.
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Sample data loaded' }));
});

it('lists missing settings on the bank file page with a button to open them', () => {
  render(<App />);
  go('bank-file');
  const alert = screen.getByRole('alert');
  expect(within(alert).getAllByRole('listitem').length).toBeGreaterThan(1);
  const open = within(alert).getByRole('link', { name: 'Open settings' });
  expect(open.className).toContain('btn primary');
  expect(open.getAttribute('href')).toBe('#/settings');
});

function textFile(name: string, text: string): File {
  const file = new File([text], name);
  file.arrayBuffer = () => Promise.resolve(new TextEncoder().encode(text).buffer as ArrayBuffer);
  return file;
}

it('imports a CSV that has only late fees', async () => {
  render(<App />);
  go('cleanup');
  const choose = (text: string) =>
    act(async () => {
      fireEvent.change(screen.getByLabelText('Choose CSV file'), { target: { files: [textFile('fees.csv', text)] } });
    });
  await choose('Tenant,Unit\nAnn Lee,4B\n');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Import 1 rows' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await choose('Tenant,Late Fee\nAnn Lee,75.00\nBo Park,\n');
  fireEvent.click(screen.getByRole('button', { name: 'Import 2 rows' }));
  expect(screen.getByText(/Imported 1 rows\. Not imported.*data rows 2/)).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Late fee for Ann Lee reversed' })).toBeTruthy();
});

it('offers the export when there are only payments to review', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  act(() => update((s) => ({ ...s, queue: s.queue.filter((q) => q.payee === 'CEDAR POINT LANDSC') })));
  go('double-check');
  fireEvent.click(screen.getByRole('button', { name: 'Export cancel and review list' }));
  expect(downloaded).toHaveLength(1);
});

it('backs up everything and restores it after an erase, but refuses other files', async () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  const before = getState();
  go('settings');
  fireEvent.click(screen.getByRole('button', { name: 'Download backup' }));
  const backup = await downloaded[0].text();
  fireEvent.click(screen.getByRole('button', { name: 'Erase everything' }));
  expect(getState().register).toEqual([]);

  const restore = (text: string) =>
    act(async () => {
      fireEvent.change(screen.getByLabelText('Restore backup'), { target: { files: [textFile('b.json', text)] } });
    });
  await restore('{"hello":1}');
  expect(screen.getByRole('alert').textContent).toContain('Nothing was changed');
  expect(getState().register).toEqual([]);
  await restore(backup);
  expect(getState()).toEqual(before);
});

it('gives the file preview one tab stop and moves with the arrow keys', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Load sample data' }));
  go('bank-file');
  const lines = within(screen.getByRole('group', { name: /^File records/ })).getAllByRole('button');
  expect(lines.filter((l) => l.tabIndex === 0)).toEqual([lines[0]]);
  fireEvent.keyDown(lines[0], { key: 'ArrowDown' });
  expect(document.activeElement).toBe(lines[1]);
  expect(screen.getByRole('heading', { name: 'Line 2: Batch header' })).toBeTruthy();
  fireEvent.keyDown(lines[1], { key: 'End' });
  expect(lines.filter((l) => l.tabIndex === 0)).toEqual([lines[lines.length - 1]]);
});

it('imports a CSV through the mapping step', async () => {
  render(<App />);
  go('payments');
  const csv = 'Payee,Routing,Account,Net,Type\nDana Hartwell,021000021,12345678,"1,250.00",Owner\nBad Row,021000022,1,0,Owner\n';
  const file = new File([csv], 'draws.csv');
  file.arrayBuffer = () => Promise.resolve(new TextEncoder().encode(csv).buffer as ArrayBuffer);
  await act(async () => {
    fireEvent.change(screen.getByLabelText('Choose CSV file'), { target: { files: [file] } });
  });
  // "Net" is not recognised and there is no account type column, so import waits for the user.
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Import 2 rows' });
  expect(button.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('If account type is blank, use'), { target: { value: 'checking' } });
  fireEvent.click(button);

  const { payments } = getState();
  expect(payments.map((p) => [p.payee, p.amountCents, p.accountType, p.include])).toEqual([
    ['Dana Hartwell', 125000, 'checking', true],
    ['Bad Row', 0, 'checking', false],
  ]);
  expect(screen.getByText(/fails the ABA checksum/)).toBeTruthy();
});
