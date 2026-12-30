import { useEffect, useRef, useState } from 'react';
import { downloadText } from '../browser';
import { decodeCsv, parseCsv, type CsvTable } from '../lib/csv';
import { applyMapping, guessMapping, type FieldDef, type Mapping } from '../lib/mapping';
import { Field, Notice, SelectField } from './ui';

interface Props {
  fields: FieldDef[];
  /** At least one of these optional fields must be matched. */
  needOneOf?: string[];
  sampleName: string;
  sampleCsv: string;
  hasExisting: boolean;
  /** Returns a message to show after the import. */
  onImport: (rows: Record<string, string>[], mode: 'replace' | 'append') => string;
}

export function CsvImport({ fields, needOneOf, sampleName, sampleCsv, hasExisting, onImport }: Props) {
  const [table, setTable] = useState<CsvTable | null>(null);
  const [fileName, setFileName] = useState('');
  const [mapping, setMapping] = useState<Mapping>({});
  const [fallbacks, setFallbacks] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<'replace' | 'append'>('replace');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const heading = useRef<HTMLHeadingElement>(null);
  // The file button disappears once a file is open, so move focus on to the next step.
  useEffect(() => {
    if (table) heading.current?.focus();
  }, [table]);

  const open = async (file: File | undefined) => {
    if (!file) return;
    setDone('');
    setError('');
    try {
      const parsed = parseCsv(decodeCsv(new Uint8Array(await file.arrayBuffer())));
      setTable(parsed);
      setFileName(file.name);
      setMapping(guessMapping(parsed.headers, fields));
      setFallbacks({});
    } catch (e) {
      setTable(null);
      setError(e instanceof Error ? e.message : 'The file could not be read.');
    }
  };

  const missing = fields.filter((f) => f.required && mapping[f.key] === -1 && !fallbacks[f.key]);
  const oneOf = fields.filter((f) => needOneOf?.includes(f.key));
  const lacksOne = oneOf.length > 0 && oneOf.every((f) => mapping[f.key] === -1);
  const mapped = fields.map((f) => mapping[f.key]).filter((c) => c >= 0);
  const repeated = new Set(mapped).size !== mapped.length;

  const finish = () => {
    if (!table) return;
    setDone(onImport(applyMapping(table.rows, mapping, fallbacks), mode));
    setTable(null);
  };

  return (
    <div className="import">
      {!table && (
        <div className="row">
          <label className="btn primary file-btn">
            Choose CSV file
            <input
              type="file"
              accept=".csv,.txt,text/csv"
              onChange={(e) => {
                void open(e.target.files?.[0]);
                // Lets the same file be picked again after it is corrected.
                e.target.value = '';
              }}
            />
          </label>
          <button type="button" className="btn" onClick={() => downloadText(sampleName, sampleCsv, 'text/csv')}>
            Download example CSV
          </button>
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {done && <Notice tone="ok">{done}</Notice>}

      {table && (
        <div className="mapping">
          <h3 ref={heading} tabIndex={-1}>
            Match the columns
          </h3>
          <p>
            {fileName}: {table.rows.length} rows. Check each match against the example value before you import.
          </p>
          {table.skippedLines > 0 && (
            <Notice>
              Skipped {table.skippedLines} title {table.skippedLines === 1 ? 'line' : 'lines'} above the header row.
            </Notice>
          )}
          {table.unevenRows.length > 0 && (
            <Notice tone="warn">
              {table.unevenRows.length} rows have a different number of cells than the header (first: data row{' '}
              {table.unevenRows[0]}). Values there may be in the wrong column.
            </Notice>
          )}
          <div className="grid">
            {fields.map((f) => {
              const col = mapping[f.key];
              const example = col >= 0 ? table.rows.map((r) => r[col]).find(Boolean) : undefined;
              return (
                <div key={f.key} className="map-item">
                  <Field label={f.required ? f.label : `${f.label} (optional)`}>
                    {(props) => (
                      <select
                        {...props}
                        value={col}
                        onChange={(e) => setMapping({ ...mapping, [f.key]: Number(e.target.value) })}
                      >
                        <option value={-1}>Not in this file</option>
                        {table.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h || `Column ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  {col >= 0 && (
                    <p className="example">
                      Example: <span className="mono">{example ?? 'all blank'}</span>
                    </p>
                  )}
                  {f.fallback && (
                    <SelectField
                      label={`If ${f.label.toLowerCase()} is blank, use`}
                      value={fallbacks[f.key] ?? ''}
                      onChange={(v) => setFallbacks({ ...fallbacks, [f.key]: v })}
                      options={[{ value: '', label: 'Nothing; flag the row' }, ...f.fallback]}
                    />
                  )}
                </div>
              );
            })}
          </div>
          {hasExisting && (
            <SelectField
              label="Rows already in the list"
              hint="Replacing them also clears their ticks, edits and statuses."
              value={mode}
              onChange={setMode}
              options={[
                { value: 'replace', label: 'Replace them' },
                { value: 'append', label: 'Keep them and add these' },
              ]}
            />
          )}
          {missing.length > 0 && (
            <Notice tone="warn">Still needed: {missing.map((f) => f.label.toLowerCase()).join(', ')}.</Notice>
          )}
          {lacksOne && (
            <Notice tone="warn">Match at least one of: {oneOf.map((f) => f.label.toLowerCase()).join(', ')}.</Notice>
          )}
          {repeated && <Notice tone="warn">Two fields use the same column. Each column can be used once.</Notice>}
          <div className="row">
            <button type="button" className="btn primary" disabled={missing.length > 0 || lacksOne || repeated} onClick={finish}>
              Import {table.rows.length} rows
            </button>
            <button type="button" className="btn" onClick={() => setTable(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
