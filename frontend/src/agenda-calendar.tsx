import { useRef, useState } from 'react';

const fixedHolidays: Record<string, string> = {
  '01-01': 'Confraternização Universal', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho',
  '09-07': 'Independência do Brasil', '10-12': 'Nossa Senhora Aparecida', '11-02': 'Finados',
  '11-15': 'Proclamação da República', '11-20': 'Dia Nacional de Zumbi e da Consciência Negra', '12-25': 'Natal',
};
function dateAt(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}
const iso = (date: Date) => date.toISOString().slice(0, 10);
const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
const fullDay = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone: 'UTC' });

function goodFriday(year: number) {
  // Gregorian computus, followed by the two days preceding Easter Sunday.
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - c % 4) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const value = h + l - 7 * m + 114;
  return iso(dateAt(year, Math.floor(value / 31) - 1, (value % 31) - 1));
}

export function nationalHoliday(date: string) {
  if (date === goodFriday(Number(date.slice(0, 4)))) return 'Paixão de Cristo';
  if (date.slice(5) === '11-20' && Number(date.slice(0, 4)) < 2024) return undefined;
  return fixedHolidays[date.slice(5)];
}

type CalendarProps = {
  value: string;
  change: (date: string) => void;
  fieldLabel?: string;
  monthOnly?: boolean;
  min?: string;
  max?: string;
};

const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' });

export function AgendaCalendar({ value, change, fieldLabel, monthOnly, min, max }: CalendarProps) {
  const today = new Date();
  const localMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const firstMonth = min?.slice(0, 7) || '0001-01';
  const lastMonth = max?.slice(0, 7) || '9999-12';
  const preferredMonth = value.slice(0, 7) || localMonth;
  const initialMonth = preferredMonth < firstMonth ? firstMonth : preferredMonth > lastMonth ? lastMonth : preferredMonth;
  const picker = useRef<HTMLDetailsElement>(null);
  const [visibleMonth, setVisibleMonth] = useState(initialMonth);
  const year = Number(visibleMonth.slice(0, 4));
  const month = Number(visibleMonth.slice(5)) - 1;
  const first = dateAt(year, month, 1);
  const days = dateAt(year, month + 1, 0).getUTCDate();

  function pick(date: string) {
    change(date);
    close();
  }

  function moveMonth(offset: number) {
    const next = iso(dateAt(year, month + offset, 1)).slice(0, 7);
    setVisibleMonth(next < firstMonth ? firstMonth : next > lastMonth ? lastMonth : next);
  }

  function close() {
    if (!picker.current) return;
    picker.current.open = false;
    picker.current.querySelector('summary')?.focus();
  }
  return <details ref={picker} className="agenda-calendar" onToggle={event => {
    if (event.currentTarget.open) setVisibleMonth(initialMonth);
  }} onKeyDown={event => {
    if (event.key === 'Escape' && picker.current?.open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }}>
    <summary aria-label={fieldLabel ? 'Abrir calendário: ' + fieldLabel : 'Calendário da agenda, ' + shortDay.format(new Date(value + 'T12:00:00Z'))}>
      {!fieldLabel && <span>{shortDay.format(new Date(value + 'T12:00:00Z'))}</span>}
      <span className="agenda-calendar-icon" aria-hidden="true" />
    </summary>
    <div className="agenda-calendar-panel" aria-label={fieldLabel || 'Selecionar data da agenda'}>
      <div className="date-controls agenda-month-controls">
        <button type="button" aria-label={monthOnly ? 'Ano anterior' : 'Mês anterior'}
          disabled={(monthOnly ? visibleMonth.slice(0, 4) <= firstMonth.slice(0, 4) : visibleMonth <= firstMonth)}
          onClick={() => moveMonth(monthOnly ? -12 : -1)}>‹</button>
        <strong aria-live="polite">{monthOnly ? year : monthName.format(first)}</strong>
        <button type="button" aria-label={monthOnly ? 'Próximo ano' : 'Próximo mês'}
          disabled={(monthOnly ? visibleMonth.slice(0, 4) >= lastMonth.slice(0, 4) : visibleMonth >= lastMonth)}
          onClick={() => moveMonth(monthOnly ? 12 : 1)}>›</button>
      </div>
      {monthOnly ? <div className="agenda-calendar-grid calendar-month-grid">
        {Array.from({ length: 12 }, (_, index) => {
          const date = dateAt(year, index, 1);
          const option = iso(date).slice(0, 7);
          return <button type="button" key={option} disabled={option < firstMonth || option > lastMonth}
            aria-current={option === value ? 'date' : undefined} onClick={() => pick(option)}>{monthLabel.format(date)}</button>;
        })}
      </div> : <div className="agenda-calendar-grid">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(day => <small key={day}>{day}</small>)}
        {Array.from({ length: first.getUTCDay() }, (_, index) => <span aria-hidden="true" key={'blank-' + index} />)}
        {Array.from({ length: days }, (_, index) => {
          const day = dateAt(year, month, index + 1);
          const date = iso(day);
          const holiday = fieldLabel ? undefined : nationalHoliday(date);
          return <button type="button" key={date} className={holiday ? 'agenda-holiday' : undefined}
            disabled={(min !== undefined && date < min) || (max !== undefined && date > max)}
            aria-current={date === value ? 'date' : undefined} aria-label={fullDay.format(day) + (holiday ? ' · ' + holiday : '')}
            title={holiday} onClick={() => pick(date)}>{index + 1}</button>;
        })}
      </div>}
      {!fieldLabel && <small className="agenda-calendar-legend"><span aria-hidden="true" /> Feriado nacional</small>}
    </div>
  </details>;
}
