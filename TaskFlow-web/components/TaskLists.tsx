import { useId, useState } from 'react';
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react';
import { useCalendarDay } from '../contexts/useCalendarDay';
import { useLanguage } from '../contexts/LanguageContext';
import { tagLabel } from '../contexts/presentation';
import { Priority, Status, type Project, type ProjectMember, type Task, type User } from '../types';
import { compareDueDates, matchesDueDate } from '../services/taskDates';
import ListView from './ListView';

type ListProps = { tasks: Task[]; users: Record<string, User>; onClickTask: (task: Task) => void };
type Option = { value: string; label: string };
type Filters = { query: string; assignee: string; status: string; priority: string; tag: string; due: string };
const emptyFilters: Filters = { query: '', assignee: '', status: '', priority: '', tag: '', due: '' };
const dateScopes = ['today', 'week', 'overdue', 'none'];
const myScopes = ['open', 'today', 'week', 'overdue', 'completed'];

function SelectFilter({ label, value, options, onChange }: {
  label: string; value: string; options: Option[]; onChange: (value: string) => void;
}) {
  const { t } = useLanguage();
  const id = useId();
  return (
    <div className="min-w-0">
      <label className="ui-label" htmlFor={id}>{label}</label>
      <span className="ui-select mt-1">
        <select id={id} value={value} onChange={event => onChange(event.target.value)} className="ui-field">
          <option value="">{t('filter.all')}</option>
          {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
      </span>
    </div>
  );
}

export function ProjectTaskList({ tasks, members, ...list }: ListProps & { members: ProjectMember[] }) {
  const { language, t } = useLanguage();
  const today = useCalendarDay();
  const filtersId = useId();
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [showFilters, setShowFilters] = useState(false);
  function change(field: keyof Filters, value: string) {
    setFilters(previous => ({ ...previous, [field]: value }));
  }
  const query = filters.query.trim().toLocaleLowerCase(language);
  const tags = [...new Set(tasks.flatMap(task => task.tags))].sort();
  const results = tasks.filter(task => {
    const status = task.isDeleted ? 'archived' : task.status;
    const matchingAssignee = filters.assignee === 'unassigned' ? task.assigneeIds.length === 0 : task.assigneeIds.includes(filters.assignee);
    return (!query || [task.title, task.description].some(value => value.toLocaleLowerCase(language).includes(query))) &&
      (!filters.assignee || matchingAssignee) && (!filters.status || status === filters.status) &&
      (!filters.priority || task.priority === filters.priority) && (!filters.tag || task.tags.includes(filters.tag)) &&
      matchesDueDate(task, filters.due, today);
  });
  const archived = results.filter(task => task.isDeleted).length;
  const statusOptions = Object.values(Status).map(value => ({ value, label: t('status.' + value.toLowerCase()) }));
  const activeFilters = Object.entries(filters).filter(([field, value]) => field !== 'query' && value).length;
  const hasFilters = Boolean(activeFilters || query);
  return <ListView {...list} today={today} tasks={results} emptyMessage={t(tasks.length ? 'filter.empty' : 'column.empty_project')} toolbar={
    <div className="mb-3 space-y-2">
      <div className="ui-surface space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1 basis-40">
            <span className="sr-only">{t('filter.search')}</span>
            <Search aria-hidden="true" className="ui-muted pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2" />
            <input type="search" className="ui-field ps-9" value={filters.query} maxLength={240}
              onChange={event => change('query', event.target.value)} placeholder={t('filter.search_placeholder')} />
          </label>
          <button type="button" className="ui-button" aria-expanded={showFilters} aria-controls={filtersId}
            onClick={() => setShowFilters(value => !value)}>
            <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />{t('filter.options')}
            {activeFilters > 0 && <span className="ui-badge" data-tone="blue">{activeFilters}</span>}
          </button>
        </div>
        <div id={filtersId} hidden={!showFilters}>
          <div className="ui-divider grid gap-2 border-t pt-3 min-[420px]:grid-cols-2 xl:grid-cols-5">
            <SelectFilter label={t('label.assignees')} value={filters.assignee} onChange={value => change('assignee', value)}
              options={[{ value: 'unassigned', label: t('filter.unassigned') }, ...members.map(member => ({ value: member.id, label: member.name }))]} />
            <SelectFilter label={t('label.status')} value={filters.status} onChange={value => change('status', value)}
              options={[...statusOptions, { value: 'archived', label: t('status.archived') }]} />
            <SelectFilter label={t('label.priority')} value={filters.priority} onChange={value => change('priority', value)}
              options={Object.values(Priority).map(value => ({ value, label: t('priority.' + value.toLowerCase()) }))} />
            <SelectFilter label={t('label.tags')} value={filters.tag} onChange={value => change('tag', value)}
              options={tags.map(value => ({ value, label: tagLabel(value, t) }))} />
            <SelectFilter label={t('label.deadline')} value={filters.due} onChange={value => change('due', value)}
              options={dateScopes.map(value => ({ value, label: t('filter.' + value) }))} />
          </div>
        </div>
      </div>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 px-1">
        <p className="ui-meta" role="status">{archived > 0
          ? t('list.archive_summary', { total: results.length, archived })
          : t('filter.results', { count: results.length })}</p>
        {hasFilters && (
          <button type="button" className="ui-button ui-button--quiet ui-button--small"
            onClick={() => setFilters(emptyFilters)}>{t('filter.clear')}</button>
        )}
      </div>
    </div>
  } />;
}

export function MyTasks({ tasks, projects, userId, ...list }: ListProps & { projects: Project[]; userId: string }) {
  const { t } = useLanguage();
  const [scope, setScope] = useState('open');
  const today = useCalendarDay();
  const projectNames = Object.fromEntries(projects.map(project => [project.id, project.name]));
  const visible = tasks.filter(task => !task.isDeleted && task.assigneeIds.includes(userId) &&
    (scope === 'completed' ? task.status === Status.COMPLETED
      : task.status !== Status.COMPLETED && matchesDueDate(task, scope, today)))
    .sort(compareDueDates);
  return <ListView {...list} projectNames={projectNames} today={today} tasks={visible}
    emptyMessage={t('filter.empty_' + scope)} toolbar={
    <div className="mb-3 space-y-2">
      <div className="ui-surface flex flex-wrap gap-1 p-1" role="group" aria-label={t('nav.my_tasks')}>
        {myScopes.map(value => (
          <button key={value} type="button" className="ui-button ui-button--quiet" aria-pressed={scope === value}
            onClick={() => setScope(value)}>{t('filter.' + value)}</button>
        ))}
      </div>
      <p className="ui-meta px-1" role="status">{t('filter.results', { count: visible.length })}</p>
    </div>
  } />;
}
