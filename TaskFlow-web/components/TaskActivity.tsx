import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { formatDueDate } from '../contexts/presentation';
import { api, apiErrorMessage } from '../services/api';
import type { MemberReference, Task, TaskActivityEntry, TaskActivityPage } from '../types';

export default function TaskActivity({ task }: { task: Task }) {
  const { language, t } = useLanguage();
  const { id, projectId, version } = task;
  const [open, setOpen] = useState(false);
  const [before, setBefore] = useState<string | null>(null);
  const [page, setPage] = useState<TaskActivityPage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, setRevision] = useState(0);
  const format = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
  const listFormat = new Intl.ListFormat(language);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    api.listTaskActivity(projectId, id, before, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setPage(result);
      setError(null);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason);
    });
    return () => controller.abort();
  }, [open, projectId, id, version, before, revision]);

  function changePage(cursor: string | null) {
    setPage(null);
    setError(null);
    setBefore(cursor);
  }

  function describeChanges({ changes }: TaskActivityEntry) {
    const status = (value: string) => t('status.' + value.toLowerCase());
    const date = (value: string | null) => value ? formatDueDate(value, language, t) : t('filter.none');
    const assignees = (members: MemberReference[]) =>
      members.length ? listFormat.format(members.map(member => member.name)) : t('filter.unassigned');
    return [
      changes.status && t('activity.status_change', { from: status(changes.status.from), to: status(changes.status.to) }),
      changes.dueDate && t('activity.due_change', { from: date(changes.dueDate.from), to: date(changes.dueDate.to) }),
      changes.assignees && t('activity.assignee_change', { from: assignees(changes.assignees.from), to: assignees(changes.assignees.to) }),
      changes.archived && t(changes.archived.to ? 'activity.archived' : 'activity.restored'),
    ].filter(Boolean);
  }

  return (
    <details className="group ui-divider border-t pt-2.5" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="ui-section-title flex cursor-pointer list-none items-center gap-2">
        <ChevronDown className="ui-muted h-4 w-4 -rotate-90 group-open:rotate-0" aria-hidden="true" />
        {t('activity.title')}
      </summary>
      <div className="mt-2 space-y-2">
        {error ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="ui-error" role="alert">{apiErrorMessage(error, t, 'activity.load_failed')}</p>
            <button type="button" className="ui-button ui-button--small" onClick={() => setRevision(value => value + 1)}>
              {t('comments.retry')}
            </button>
          </div>
        ) : !page ? <p className="ui-muted" role="status">{t('activity.loading')}</p>
          : page.items.length === 0 ? <p className="ui-muted">{t('activity.empty')}</p> : (
            <ol className="divide-y divide-[var(--ui-divider)]">
              {page.items.map(entry => (
                <li key={entry.id} className="space-y-1 py-2">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="ui-label break-words">{entry.actorName ?? t('activity.unknown_actor')}</span>
                    <time className="ui-meta" dateTime={entry.createdAt}>{format.format(new Date(entry.createdAt))}</time>
                  </div>
                  <ul className="space-y-0.5">
                    {describeChanges(entry).map((change, index) => <li key={index} className="break-words">{change}</li>)}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        <div className="flex flex-wrap gap-2">
          {before && <button type="button" className="ui-button ui-button--small" onClick={() => changePage(null)}>{t('activity.latest')}</button>}
          {!error && page?.nextBefore && <button type="button" className="ui-button ui-button--small"
            onClick={() => changePage(page.nextBefore)}>{t('activity.older')}</button>}
        </div>
      </div>
    </details>
  );
}
