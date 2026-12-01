import { useId } from 'react';
import { useLanguage } from '../contexts/LanguageContext';

export type Schedule = { plannedStartDate: string; dueDate: string };

export function invalidSchedule({ plannedStartDate, dueDate }: Schedule) {
  return Boolean(plannedStartDate && dueDate && plannedStartDate > dueDate);
}

export default function ScheduleFields({ value, onChange, disabled }: {
  value: Schedule;
  onChange: (schedule: Schedule) => void;
  disabled?: boolean;
}) {
  const { t } = useLanguage();
  const errorId = useId();
  const invalid = invalidSchedule(value);
  return (
    <fieldset disabled={disabled} className="space-y-1.5">
      <legend className="sr-only">{t('label.schedule')}</legend>
      <div className="grid grid-cols-2 gap-3">
        <label className="ui-label block min-w-0">
          {t('label.planned_start')}
          <input type="date" value={value.plannedStartDate} className="ui-field mt-1"
            aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined}
            onChange={event => onChange({ ...value, plannedStartDate: event.target.value })} />
        </label>
        <label className="ui-label block min-w-0">
          {t('label.deadline')}
          <input type="date" value={value.dueDate} className="ui-field mt-1"
            aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined}
            onChange={event => onChange({ ...value, dueDate: event.target.value })} />
        </label>
      </div>
      {invalid && <p id={errorId} className="ui-error" role="alert">{t('error.invalid_schedule')}</p>}
    </fieldset>
  );
}
