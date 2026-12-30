import { useState, type KeyboardEvent } from 'react';
import { field, LAYOUT, maskAccount, RECORD_NAMES, recordType, type RecordType } from '../lib/nachaCheck';
import { Check } from './ui';

const TYPES = Object.keys(RECORD_NAMES) as RecordType[];
const className = (type: RecordType) => `rec-${type}`;

export function FilePreview({ lines }: { lines: string[] }) {
  const [showAccounts, setShowAccounts] = useState(false);
  const [selected, setSelected] = useState(0);
  const shown = showAccounts ? lines : lines.map(maskAccount);
  const index = Math.min(selected, lines.length - 1);
  const type = recordType(lines[index]);
  const present = new Set(lines.map(recordType));

  /** One Tab stop for the whole list; arrow keys move between lines. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = lines.length - 1;
    const targets: Record<string, number> = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: last };
    if (!(e.key in targets)) return;
    e.preventDefault();
    const next = Math.min(last, Math.max(0, targets[e.key]));
    setSelected(next);
    e.currentTarget.querySelectorAll('button')[next]?.focus();
  };

  return (
    <div className="preview">
      <div className="legend">
        {TYPES.filter((t) => present.has(t)).map((t) => (
          <span key={t} className={`tag ${className(t)}`}>
            {t === 'padding' ? '' : `${t} `}
            {RECORD_NAMES[t]}
          </span>
        ))}
      </div>
      <Check checked={showAccounts} onChange={setShowAccounts}>
        Show full account numbers. The downloaded file always has them.
      </Check>
      <div
        className="records"
        role="group"
        aria-label="File records. Use the arrow keys to move between lines and see their fields."
        onKeyDown={onKeyDown}
      >
        {shown.map((line, i) => (
          <button
            key={i}
            type="button"
            className={className(recordType(lines[i]) ?? 'padding')}
            aria-pressed={i === index}
            tabIndex={i === index ? 0 : -1}
            onClick={() => setSelected(i)}
          >
            <span className="line-no">{i + 1}</span>
            {line}
          </button>
        ))}
      </div>
      {type && (
        <div className="inspector" aria-live="polite">
          <h3>
            Line {index + 1}: {RECORD_NAMES[type]}
          </h3>
          <dl>
            {LAYOUT[type].map(([name, start, end]) => (
              <div key={name}>
                <dt>
                  {name} <span className="pos">{start === end ? start : `${start}–${end}`}</span>
                </dt>
                <dd className="mono">{field(shown[index], start, end).trim() || 'blank'}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
