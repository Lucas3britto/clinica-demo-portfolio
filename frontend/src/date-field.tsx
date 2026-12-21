import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AgendaCalendar } from './agenda-calendar';

type Mode = 'date' | 'month' | 'datetime-local';

type DateFieldProps = {
  label: string;
  mode?: Mode;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  autoComplete?: string;
};

const placeholders: Record<Mode, string> = {
  date: 'DD/MM/AAAA',
  month: 'MM/AAAA',
  'datetime-local': 'DD/MM/AAAA HH:MM',
};

function display(value: string, mode: Mode) {
  if (!value) return '';
  const [year, month, day] = value.slice(0, 10).split('-');
  if (mode === 'month') return `${month}/${year}`;
  const date = `${day}/${month}/${year}`;
  return mode === 'date' ? date : `${date} ${value.slice(11, 16)}`;
}

function parse(text: string, mode: Mode) {
  if (!text) return '';
  if (mode === 'month') {
    const match = /^(0[1-9]|1[0-2])\/(\d{4})$/.exec(text);
    return match && Number(match[2]) > 0 ? `${match[2]}-${match[1]}` : null;
  }
  const match = /^(\d{2})\/(\d{2})\/(\d{4})(?: ([01]\d|2[0-3]):([0-5]\d))?$/.exec(text);
  if (!match || !Number(match[3]) || Boolean(match[4]) !== (mode === 'datetime-local')) return null;
  const [, day, month, year, hour, minute] = match;
  const iso = `${year}-${month}-${day}`;
  const date = new Date(iso + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return null;
  return hour ? `${iso}T${hour}:${minute}` : iso;
}

export function DateField({
  label, mode = 'date', name, value, defaultValue = '', onChange, min, max, required, disabled, autoComplete,
}: DateFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState(defaultValue);
  const [draft, setDraft] = useState<string | null>(null);
  const [showError, setShowError] = useState(false);
  const [previousValue, setPreviousValue] = useState(value);
  const selected = value ?? saved;
  if (previousValue !== value) {
    setPreviousValue(value);
    setDraft(null);
  }
  const text = draft ?? display(selected, mode);
  const parsed = parse(text, mode);
  const outOfRange = (next: string) => next !== '' && ((min && next < min) || (max && next > max));
  const error = parsed === null ? `Use uma data válida no formato ${placeholders[mode]}.`
    : outOfRange(parsed) ? 'Selecione uma data dentro do período permitido.' : '';

  const feedback = showError ? error || (required && !text ? 'Preencha este campo.' : '') : '';

  useLayoutEffect(() => { input.current?.setCustomValidity(error); }, [error]);
  useEffect(() => {
    const form = input.current?.form;
    const reset = () => {
      setSaved(defaultValue);
      setDraft(null);
      setShowError(false);
    };
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, [defaultValue]);

  function edit(nextText: string) {
    const next = parse(nextText, mode);
    if (next === null || outOfRange(next) || (required && !next)) {
      setDraft(nextText);
      return;
    }
    setDraft(null);
    if (value === undefined) setSaved(next);
    onChange?.(next);
  }

  function choose(date: string) {
    if (mode !== 'datetime-local') {
      edit(display(date, mode));
      return;
    }
    const time = text.match(/ ([01]\d|2[0-3]):([0-5]\d)$/)?.[0].slice(1) || selected.slice(11, 16) || '00:00';
    edit(display(date + 'T' + time, mode));
  }

  const dateLength = mode === 'month' ? 7 : 10;
  return <div className="date-field">
    <label htmlFor={id}>{label}</label>
    <div className="date-field-entry">
      <input ref={input} id={id} type="text" value={text} placeholder={placeholders[mode]}
        autoComplete={autoComplete} required={required} disabled={disabled} maxLength={placeholders[mode].length}
        aria-invalid={feedback ? true : undefined} aria-describedby={feedback ? id + '-error' : undefined}
        onBlur={() => setShowError(true)} onInvalid={() => setShowError(true)}
        onChange={event => { setShowError(false); edit(event.target.value); }} />
      {name && <input type="hidden" name={name} value={error ? '' : parsed ?? ''} disabled={disabled} />}
      {!disabled && <AgendaCalendar value={selected.slice(0, dateLength)} change={choose}
        fieldLabel={label} monthOnly={mode === 'month'} min={min?.slice(0, dateLength)} max={max?.slice(0, dateLength)} />}
    </div>
    {feedback && <small id={id + '-error'} role="status">{feedback}</small>}
  </div>;
}
