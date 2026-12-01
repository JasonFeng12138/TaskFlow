import { useEffect, useRef, useState } from 'react';
import { Bell, CalendarClock, CircleAlert, Loader2, MessageSquare, UserRoundPlus, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { usePreferences } from '../contexts/PreferencesContext';
import { formatDueDate } from '../contexts/presentation';
import { api, ApiError, apiErrorMessage } from '../services/api';
import type { NotificationPage, TaskNotification, Workspace } from '../types';

const notificationStyle = {
  ASSIGNMENT: { Icon: UserRoundPlus, tone: 'blue' },
  MENTION: { Icon: MessageSquare, tone: 'purple' },
  DUE_SOON: { Icon: CalendarClock, tone: 'amber' },
  OVERDUE: { Icon: CircleAlert, tone: 'red' },
};

export default function NotificationsDialog({ workspace, onRefresh, onClose, onOpenTask }: {
  workspace: Workspace;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  onOpenTask: (notification: TaskNotification) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { language, t } = useLanguage();
  const { inboxFilter } = usePreferences();
  const [before, setBefore] = useState<string | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(inboxFilter === 'unread');
  const [page, setPage] = useState<NotificationPage | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const format = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
  const visibleIds = new Set(workspace.tasks.map(task => task.id));
  const items = page?.items.filter(item => visibleIds.has(item.taskId)) ?? [];

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api.listNotifications(before, unreadOnly, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setPage(result);
      setLoadError(null);
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(error);
    });
    return () => controller.abort();
  }, [before, unreadOnly, workspace, revision]);

  function changePage(cursor: string | null) {
    setBefore(cursor);
    setPage(null);
    setLoadError(null);
    setActionError(null);
  }

  function changeFilter(filter: boolean) {
    if (filter === unreadOnly) return;
    setUnreadOnly(filter);
    changePage(null);
  }

  async function read(item?: TaskNotification, openTask = false) {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      if (item) {
        await api.markNotificationRead(item.id);
      } else {
        await api.markAllNotificationsRead();
        if (before) changePage(null);
      }
      setRevision(value => value + 1);
      await onRefresh();
      if (item && openTask && dialog.current?.open) onOpenTask(item);
    } catch (error) {
      if (error instanceof ApiError && [401, 404].includes(error.status)) await onRefresh();
      setActionError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="notifications-title" className="ui-sheet ui-notifications"
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <header className="ui-dialog-header shrink-0">
        <div className="min-w-0">
          <h2 id="notifications-title" className="ui-title">{t('notifications.title')}</h2>
          <p className="ui-meta mt-1" role="status">{t('notifications.unread_total', { count: workspace.unreadNotifications })}</p>
        </div>
        <button type="button" aria-label={t('notifications.close')} onClick={onClose} className="ui-button ui-button--close ui-icon-button">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>
      <div className="ui-divider flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <div className="flex flex-wrap gap-1 rounded-[var(--ui-radius)] bg-[var(--ui-sidebar)] p-1" role="group" aria-label={t('notifications.filter')}>
          <button type="button" className="ui-button ui-button--quiet" aria-pressed={!unreadOnly}
            disabled={busy} onClick={() => changeFilter(false)}>{t('filter.all')}</button>
          <button type="button" className="ui-button ui-button--quiet" aria-pressed={unreadOnly}
            disabled={busy} onClick={() => changeFilter(true)}>{t('notifications.unread_only')}</button>
        </div>
        <button type="button" className="ui-button ui-button--quiet"
          disabled={busy || workspace.unreadNotifications === 0} onClick={() => { void read(); }}>
          {t('notifications.mark_all_read')}
        </button>
      </div>
      <div className="ui-dialog-body min-h-0 flex-1 space-y-2 overflow-y-auto">
        {actionError != null && <p className="ui-error" role="alert">{apiErrorMessage(actionError, t, 'notifications.read_failed')}</p>}
        {loadError ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="ui-error" role="alert">{apiErrorMessage(loadError, t, 'notifications.load_failed')}</p>
            <button type="button" className="ui-button ui-button--small" onClick={() => setRevision(value => value + 1)}>{t('comments.retry')}</button>
          </div>
        ) : !page ? <p className="ui-muted flex items-center gap-2" role="status">
          <Loader2 aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />{t('notifications.loading')}
        </p>
          : items.length === 0 ? (
            <div className="ui-muted grid min-h-36 place-content-center justify-items-center gap-2 text-center">
              <Bell aria-hidden="true" className="h-5 w-5" />
              <p>{t(unreadOnly ? 'notifications.empty_unread' : 'notifications.empty')}</p>
            </div>
          ) : (
            <ol className="divide-y divide-[var(--ui-divider)]">
              {items.map(item => {
                const { Icon, tone } = notificationStyle[item.kind];
                return (
                  <li key={item.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 py-3 first:pt-0">
                    <span className="ui-badge grid h-8 w-8 place-items-center" data-tone={tone}>
                      <Icon aria-hidden="true" className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="ui-label break-words">{t('notifications.' + item.kind.toLowerCase(), {
                          name: item.actorName ?? t('activity.unknown_actor'),
                          date: item.reminderDueDate ? formatDueDate(item.reminderDueDate, language, t) : '',
                        })}</span>
                        {!item.readAt && <span className="ui-badge" data-tone="blue">{t('notifications.unread')}</span>}
                      </p>
                      <button type="button" disabled={busy} onClick={() => { void read(item, true); }}
                        className="ui-button ui-button--quiet ui-task-link my-0.5">{item.taskTitle}</button>
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <p className="ui-meta min-w-0 break-words">
                          {item.projectName} · <time dateTime={item.createdAt}>{format.format(new Date(item.createdAt))}</time>
                        </p>
                        {!item.readAt && <button type="button" disabled={busy} className="ui-button ui-button--small"
                          onClick={() => { void read(item, false); }}>{t('notifications.mark_read')}</button>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
      </div>
      {(before || (!loadError && page?.nextBefore)) && (
        <footer className="ui-dialog-footer flex shrink-0 flex-wrap gap-2">
          {before && <button type="button" className="ui-button ui-button--small" disabled={busy} onClick={() => changePage(null)}>{t('notifications.latest')}</button>}
          {!loadError && page?.nextBefore && <button type="button" className="ui-button ui-button--small"
            disabled={busy} onClick={() => changePage(page.nextBefore)}>{t('notifications.older')}</button>}
        </footer>
      )}
    </dialog>
  );
}
