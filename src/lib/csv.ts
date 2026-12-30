export interface CsvTable {
  headers: string[];
  rows: string[][];
  /** 1-based data row numbers whose cell count differs from the header. */
  unevenRows: number[];
  /** Report title lines found above the header row and left out. */
  skippedLines: number;
}

/** Turns file bytes into text. Older Excel CSVs are Windows-1252, which would garble accented names as UTF-8. */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3) {
    throw new Error('This is an Excel workbook, not a CSV. Open it and save it as CSV first.');
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function detectDelimiter(text: string): string {
  let quoted = false;
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    // Report titles come before the header, so read on to the first line that has a delimiter.
    else if (!quoted && (ch === '\n' || ch === '\r') && Object.values(counts).some(Boolean)) break;
    else if (!quoted && ch in counts) counts[ch]++;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

/** RFC 4180 parser: quoted cells, doubled quotes, line breaks inside quotes, BOM, any line ending. */
export function parseCsv(input: string): CsvTable {
  const text = input.replace(/^\uFEFF/, '').replace(/^[\r\n]+/, '');
  const delimiter = detectDelimiter(text);
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;

  const endCell = () => {
    record.push(cell.trim());
    cell = '';
  };
  const endRecord = () => {
    endCell();
    if (record.some((c) => c !== '')) records.push(record);
    record = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (ch === delimiter) endCell();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRecord();
    } else cell += ch;
  }
  if (quoted) throw new Error('The file ends inside a quoted cell. It may be cut off; export it again.');
  endRecord();

  if (records.length === 0) throw new Error('The file is empty.');
  // Reports often start with a title and a date range, each alone on its line.
  const filled = (r: string[]) => r.filter(Boolean).length;
  let skippedLines = 0;
  if (records.some((r) => filled(r) >= 3)) {
    while (filled(records[0]) < 2) {
      records.shift();
      skippedLines++;
    }
  }
  if (records.length === 1) {
    throw new Error('Only one line found. The file needs a header row and at least one data row.');
  }
  const [headers, ...rows] = records;
  const unevenRows = rows.flatMap((r, i) => (r.length === headers.length ? [] : [i + 1]));
  return { headers, rows, unevenRows, skippedLines };
}

/** Quotes where needed, and defuses cells a spreadsheet would run as a formula. */
export function toCsv(rows: string[][]): string {
  const cell = (value: string) => {
    const formula = /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value);
    const safe = formula ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
