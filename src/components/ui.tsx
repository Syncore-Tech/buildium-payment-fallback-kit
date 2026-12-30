import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { Issue } from '../types';

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </div>
  );
}

/** A form that opens in place. Focus moves to its title, and back to the button that opened it on close. */
export function FormPanel({
  title,
  level: Heading = 'h2',
  onSubmit,
  children,
}: {
  title: string;
  level?: 'h2' | 'h3';
  onSubmit: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    heading.current?.focus();
    return () => {
      // The opener's row may be gone, for example after a payment is removed.
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      else document.querySelector('main')?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <form
      className="panel"
      aria-labelledby={id}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <Heading id={id} ref={heading} tabIndex={-1}>
        {title}
      </Heading>
      {children}
    </form>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode }) {
  return (
    <div className={`notice ${tone}`} role={tone === 'error' ? 'alert' : tone === 'ok' ? 'status' : undefined}>
      {children}
    </div>
  );
}

export function Issues({ issues }: { issues: Issue[] | undefined }) {
  if (!issues?.length) return null;
  return (
    <ul className="issues">
      {issues.map((i) => (
        <li key={i.code + i.message} className={i.severity}>
          {i.message}
        </li>
      ))}
    </ul>
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  issues?: Issue[];
  children: (props: { id: string; 'aria-describedby': string; 'aria-invalid': boolean }) => ReactNode;
}

export function Field({ label, hint, issues = [], children }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': `${id}-help`, 'aria-invalid': issues.some((i) => i.severity === 'error') })}
      <div id={`${id}-help`}>
        {hint && <p className="hint">{hint}</p>}
        <Issues issues={issues} />
      </div>
    </div>
  );
}

interface TextFieldProps extends Omit<FieldProps, 'children'> {
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'date' | 'tel' | 'email';
  inputMode?: 'numeric' | 'decimal';
  maxLength?: number;
  mono?: boolean;
}

export function TextField({ value, onChange, type = 'text', inputMode, maxLength, mono, ...field }: TextFieldProps) {
  return (
    <Field {...field}>
      {(props) => (
        <input
          {...props}
          type={type}
          inputMode={inputMode}
          maxLength={maxLength}
          className={mono ? 'mono' : undefined}
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

interface SelectFieldProps<T extends string> extends Omit<FieldProps, 'children'> {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}

export function SelectField<T extends string>({ value, onChange, options, ...field }: SelectFieldProps<T>) {
  return (
    <Field {...field}>
      {(props) => (
        <select {...props} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function Check({
  checked,
  onChange,
  children,
  hideLabel,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  hideLabel?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className={hideLabel ? 'check bare' : 'check'}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className={hideLabel ? 'sr-only' : undefined}>{children}</span>
    </label>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'warn' | 'error' }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
