import { toCsv } from './lib/csv';

/** Browser-only helpers. Files are built in memory; nothing is uploaded. */

export function downloadText(name: string, content: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadCsv(name: string, rows: string[][]): void {
  // The byte order mark makes Excel read accents correctly.
  downloadText(name, `\uFEFF${toCsv(rows)}`, 'text/csv');
}

/** Returns false when the browser refuses, so the caller can tell the user to copy by hand. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
