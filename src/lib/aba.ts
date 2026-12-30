/** The ninth digit that makes an eight-digit routing prefix pass the ABA checksum. */
export function abaCheckDigit(first8: string): number {
  if (!/^\d{8}$/.test(first8)) throw new Error('Expected 8 digits');
  const weights = [3, 7, 1, 3, 7, 1, 3, 7];
  const sum = weights.reduce((total, w, i) => total + w * Number(first8[i]), 0);
  return (10 - (sum % 10)) % 10;
}

export function passesAbaChecksum(routing: string): boolean {
  return /^\d{9}$/.test(routing) && abaCheckDigit(routing.slice(0, 8)) === Number(routing[8]);
}

/**
 * Prefix 99 is not assigned to any bank, so this project uses it for sample data:
 * the numbers pass the checksum but can never reach a real account.
 */
export function isSampleRouting(routing: string): boolean {
  return /^99\d{7}$/.test(routing);
}

/** Prefixes in use: 00-12 Federal Reserve, 21-32 thrifts, 61-72 electronic, 80 traveler's checks. */
function hasAssignedPrefix(routing: string): boolean {
  const p = Number(routing.slice(0, 2));
  return p <= 12 || (p >= 21 && p <= 32) || (p >= 61 && p <= 72) || p === 80;
}

/** Returns a plain-language problem, or null when the number is usable. */
export function routingProblem(routing: string, allowSample = false): string | null {
  if (!routing) return 'Routing number is missing';
  if (/^\d{8}$/.test(routing) && passesAbaChecksum(`0${routing}`)) {
    return `Routing number has 8 digits. A spreadsheet may have dropped the first zero: is it 0${routing}?`;
  }
  if (!/^\d{9}$/.test(routing)) return 'Routing number must be exactly 9 digits';
  if (/^0+$/.test(routing)) return 'Routing number is all zeros';
  if (!passesAbaChecksum(routing)) return 'Routing number fails the ABA checksum; check for a typo';
  if (isSampleRouting(routing)) {
    return allowSample ? null : 'This is a sample routing number, not a real bank';
  }
  if (!hasAssignedPrefix(routing)) return 'Routing number starts with digits no US bank uses';
  return null;
}
