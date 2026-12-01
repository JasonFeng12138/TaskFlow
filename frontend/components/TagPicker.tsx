import { useId, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { tagLabel, tagMatches } from '../contexts/presentation';
import type { Tag } from '../types';

export default function TagPicker({ id, tags, selected, disabled = false, onSelect }: {
  id: string;
  tags: Tag[];
  selected: string[];
  disabled?: boolean;
  onSelect: (name: string) => boolean | Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const listId = useId();
  const term = search.trim().toLowerCase();
  const choices = tags
    .filter(tag => !selected.includes(tag.name))
    .map(tag => ({ name: tag.name, label: tagLabel(tag.name, t) }))
    .filter(tag => tag.name.toLowerCase().includes(term) || tag.label.toLowerCase().includes(term));

  if (term && !tags.some(tag => tagMatches(tag.name, term, t)) &&
      !selected.some(name => tagMatches(name, term, t))) {
    choices.push({ name: search.trim().toUpperCase(), label: t('tag.create', { name: search.trim() }) });
  }
  const expanded = open && !disabled && choices.length > 0;
  const activeChoice = choices[highlighted];

  async function choose(name: string) {
    if (disabled) return;
    setOpen(false);
    setHighlighted(-1);
    if (await onSelect(name)) setSearch('');
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      setOpen(false);
      setHighlighted(-1);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!choices.length) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setHighlighted(index => index < 0
        ? (step > 0 ? 0 : choices.length - 1)
        : (index + step + choices.length) % choices.length);
      return;
    }
    if (event.key === 'Enter' && (expanded || term)) {
      event.preventDefault();
      const exact = choices.find(choice => tagMatches(choice.name, search, t));
      const choice = activeChoice ?? exact ?? choices[0];
      if (choice) void choose(choice.name);
    }
  }

  return (
    <div className="relative">
      <span className="ui-select">
        <input id={id} role="combobox" aria-autocomplete="list" aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={expanded && activeChoice ? listId + '-' + highlighted : undefined}
          placeholder={t('tag.search_placeholder')} value={search} maxLength={40} disabled={disabled}
          className="ui-field" onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
          onBlur={() => { setOpen(false); setHighlighted(-1); }}
          onChange={event => { setSearch(event.target.value); setOpen(true); setHighlighted(-1); }}
          onKeyDown={handleKey} />
        <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
      </span>
      {expanded && (
        <ul id={listId} role="listbox" aria-label={t('label.tags')} className="ui-menu">
          {choices.map((choice, index) => (
            <li id={listId + '-' + index} role="option" key={choice.name} aria-selected={index === highlighted}
              className="ui-menu-option break-words" onMouseDown={event => event.preventDefault()}
              onClick={() => { void choose(choice.name); }}>
              {choice.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
