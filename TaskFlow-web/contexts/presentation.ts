import type { Language, Translate } from './LanguageContext';
import { Priority, Status } from '../types';

export const priorityTone = {
  [Priority.HIGH]: 'red',
  [Priority.MEDIUM]: 'amber',
  [Priority.LOW]: 'slate',
};

export const statusTone = {
  [Status.TODO]: 'slate',
  [Status.IN_PROGRESS]: 'blue',
  [Status.COMPLETED]: 'green',
};

const tagTones: Record<string, string> = {
  DESIGN: 'purple',
  DEV: 'blue',
  RESEARCH: 'teal',
  MARKETING: 'rose',
  LEGAL: 'slate',
  QA: 'orange',
  MEETING: 'slate',
};

export function tagTone(name: string) {
  const key = name.toUpperCase();
  return Object.hasOwn(tagTones, key) ? tagTones[key] : 'slate';
}

export function tagLabel(name: string, t: Translate) {
  return t('tag_label.' + name.toLowerCase(), undefined, name);
}

export function tagMatches(name: string, text: string, t: Translate) {
  const search = text.trim().toLowerCase();
  return name.toLowerCase() === search || tagLabel(name, t).toLowerCase() === search;
}

export function formatDueDate(value: string, language: Language, t: Translate) {
  if (value === 'Today') return t('task.due_today');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}
