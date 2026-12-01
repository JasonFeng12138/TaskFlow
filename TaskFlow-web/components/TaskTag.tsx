import { X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { tagLabel, tagTone } from '../contexts/presentation';

export default function TaskTag({ name, onRemove, disabled }: {
  name: string;
  onRemove?: () => void;
  disabled?: boolean;
}) {
  const { t } = useLanguage();
  const label = tagLabel(name, t);
  return (
    <span className="ui-badge max-w-full" data-tone={tagTone(name)}>
      <span className="truncate">{label}</span>
      {onRemove && (
        <button type="button" className="ui-tag-remove" aria-label={t('tag.remove', { name: label })}
          disabled={disabled} onClick={onRemove}>
          <X aria-hidden="true" className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}
