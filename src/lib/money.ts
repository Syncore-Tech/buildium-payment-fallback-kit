const PLAIN = /^(\d+|\d{1,3}(?:,\d{3})+)?(?:\.(\d{1,2}))?$/;

/**
 * Reads money text as whole cents. Returns null rather than guessing when the
 * format is unclear ("1,23", "1.234,56", "12.345").
 */
export function parseCents(raw: string): number | null {
  let text = raw.trim().replace(/^USD\s*|\s*USD$/i, '');
  let negative = false;
  const parens = /^\((.*)\)$/.exec(text);
  if (parens) {
    negative = true;
    text = parens[1].trim();
  }
  const signed = /^(?:-\s*\$?|\$\s*-)\s*(.*)$/.exec(text) ?? /^(.*?)\s*-$/.exec(text);
  if (signed) {
    if (negative) return null;
    negative = true;
    text = signed[1];
  }
  text = text.replace(/^\$\s*/, '');
  const m = PLAIN.exec(text);
  if (!m || (m[1] === undefined && m[2] === undefined)) return null;
  const cents = Number((m[1] ?? '0').replace(/,/g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return negative && cents !== 0 ? -cents : cents;
}

export function formatCents(cents: number): string {
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toLocaleString('en-US');
  return `${cents < 0 ? '-' : ''}$${whole}.${String(abs % 100).padStart(2, '0')}`;
}

/** Unformatted amount for form fields and CSV cells. */
export function centsToInput(cents: number): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function sumCents(items: { amountCents: number | null }[]): number {
  return items.reduce((total, i) => total + (i.amountCents ?? 0), 0);
}
