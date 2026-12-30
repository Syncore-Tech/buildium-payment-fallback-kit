/** Random id. crypto.randomUUID is missing on plain-http LAN addresses, so avoid it. */
export function uid(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
}
