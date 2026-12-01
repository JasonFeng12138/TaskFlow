import { ChevronDown } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { Priority } from '../types';

export default function PrioritySelect({ id, value, disabled, onChange }: {
  id: string;
  value: Priority;
  disabled?: boolean;
  onChange: (priority: Priority) => void;
}) {
  const { t } = useLanguage();
  return (
    <span className="ui-select">
      <select id={id} className="ui-field" value={value} disabled={disabled}
        onChange={event => onChange(event.target.value as Priority)}>
        {[Priority.LOW, Priority.MEDIUM, Priority.HIGH].map(priority => (
          <option key={priority} value={priority}>{t('priority.' + priority.toLowerCase())}</option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
    </span>
  );
}
