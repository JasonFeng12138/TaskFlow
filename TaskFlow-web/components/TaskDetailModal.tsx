import React, { useEffect, useRef, useState } from 'react';
import { Archive, Check, ClipboardList, History, MessagesSquare, RefreshCw, RotateCcw, X } from 'lucide-react';
import { ChecklistItem, ProjectMember, Status, Tag, Task } from '../types';
import type { TaskChanges } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { formatDueDate, priorityTone, statusTone } from '../contexts/presentation';
import TaskCollaboration from './TaskCollaboration';
import PrioritySelect from './PrioritySelect';
import TagPicker from './TagPicker';
import TaskTag from './TaskTag';
import ScheduleFields, { invalidSchedule, type Schedule } from './ScheduleFields';
import TaskComments from './TaskComments';
import TaskActivity from './TaskActivity';
import TaskShareButton from './TaskShareButton';

type Props = {
  task: Task | null;
  creatorName?: string;
  members: ProjectMember[];
  currentUserId: string;
  tagOptions: Tag[];
  busy: boolean;
  error: string;
  onClose: () => void;
  onArchive: (task: Task) => void;
  onUpdateTask: (taskId: string, updates: TaskChanges, version?: number) => Promise<boolean>;
  onUpload: (file: File) => Promise<boolean>;
  onPostComment: (body: string, mentionedUserIds: string[]) => Promise<boolean>;
};

export default function TaskDetailModal({ task, creatorName, members, currentUserId, tagOptions, busy, error, onClose, onArchive, onUpdateTask, onUpload, onPostComment }: Props) {
  const { language, t } = useLanguage();
  const [draft, setDraft] = useState<{ title: string; description: string; version: number } | null>(null);
  const [itemTitle, setItemTitle] = useState('');
  const [scheduleDraft, setScheduleDraft] = useState<{ value: Schedule; version: number } | null>(null);
  const [view, setView] = useState<'overview' | 'collaboration' | 'history'>('overview');
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const isOpen = task !== null;

  useEffect(() => {
    const element = dialog.current;
    if (!isOpen || !element) return;
    const opener = document.activeElement;
    element.showModal();
    closeButton.current?.focus();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [isOpen]);

  if (!task) return null;

  const current = task;
  const completed = task.status === Status.COMPLETED;
  const editable = !task.isDeleted && !completed;
  const text = draft ?? task;
  const conflict = draft !== null && draft.version !== task.version;
  const checklist = task.checklist ?? [];
  const progress = task.progress ?? 0;
  const assigneeNames = members.filter(member => task.assigneeIds.includes(member.id)).map(member => member.name);
  const patch = (changes: TaskChanges, version?: number) => onUpdateTask(current.id, changes, version);
  const schedule = scheduleDraft?.version === task.version ? scheduleDraft.value : {
    plannedStartDate: task.plannedStartDate ?? '', dueDate: task.dueDate ?? '',
  };
  const formatDate = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
  const events = [
    [t('timeline.entry'), task.createdAt],
    [t('timeline.transit'), task.startedAt],
    [t('timeline.restarted'), task.reopenedAt],
    [t('timeline.resolved'), task.completedAt || task.lastCompletedAt],
  ].filter((event): event is [string, string] => Boolean(event[1]))
    .sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]));

  function changeText(field: 'title' | 'description', value: string) {
    setDraft(previous => ({
      title: previous?.title ?? current.title,
      description: previous?.description ?? current.description,
      version: previous?.version ?? current.version,
      [field]: value,
    }));
  }

  async function saveText(event: React.FormEvent) {
    event.preventDefault();
    if (draft && !conflict && draft.title.trim() &&
      await patch({ title: draft.title.trim(), description: draft.description }, draft.version)) setDraft(null);
  }

  async function addItem(event: React.FormEvent) {
    event.preventDefault();
    if (!itemTitle.trim()) return;
    const id = crypto.randomUUID?.() ?? 'c-' + Date.now() + '-' + Math.random();
    const item: ChecklistItem = { id, title: itemTitle.trim(), isCompleted: false };
    if (await patch({ checklist: [...checklist, item] })) setItemTitle('');
  }

  async function changeSchedule(value: Schedule) {
    setScheduleDraft({ value, version: current.version });
    if (invalidSchedule(value)) return;
    await patch({ plannedStartDate: value.plannedStartDate || null, dueDate: value.dueDate || null }, current.version);
    setScheduleDraft(null);
  }

  return (
    <dialog ref={dialog} aria-labelledby="task-detail-heading" className="ui-sheet"
      onCancel={event => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}>
      <header className="ui-divider shrink-0 space-y-2 border-b px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="ui-badge" data-tone={task.isDeleted ? 'slate' : statusTone[task.status]}>
            <span className="ui-status-dot" aria-hidden="true" />
            {task.isDeleted ? t('status.archived') : t('status.' + task.status.toLowerCase())}
          </span>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
            {task.isDeleted ? (
              <button type="button" disabled={busy} onClick={() => { void patch({ isDeleted: false }); }}
                className="ui-button">
                <RotateCcw aria-hidden="true" className="h-4 w-4" />{t('task.restore')}
              </button>
            ) : (
              <>
                {completed && (
                  <button type="button" disabled={busy} onClick={() => { void patch({ status: Status.IN_PROGRESS }); }}
                    className="ui-button">
                    <RefreshCw aria-hidden="true" className="h-4 w-4" />{t('task.reopen')}
                  </button>
                )}
                <button type="button" disabled={busy} onClick={() => onArchive(task)} className="ui-button ui-button--quiet">
                  <Archive aria-hidden="true" className="h-4 w-4" />{t('task.archive')}
                </button>
              </>
            )}
            <button ref={closeButton} type="button" aria-label={t('task.close_details')} onClick={onClose}
              className="ui-button ui-button--close ui-icon-button"><X aria-hidden="true" className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <h2 id="task-detail-heading" title={task.title}
            className={`ui-title line-clamp-3 min-w-0 flex-1 basis-40 break-words ${completed && !task.isDeleted ? 'line-through' : ''}`}>
            {task.title}
          </h2>
          <TaskShareButton task={task} />
        </div>
        <p className="ui-meta break-words">
          {t('task.created_by', { name: creatorName ?? t(task.createdById ? 'task.creator_unavailable' : 'task.creator_unrecorded') })}
        </p>
        <div role="group" aria-label={t('task.detail_sections')} className="grid grid-cols-3 gap-1">
          {([
            ['overview', ClipboardList],
            ['collaboration', MessagesSquare],
            ['history', History]
          ] as const).map(([section, Icon]) => (
            <button key={section} type="button" className="ui-button ui-button--quiet min-w-0 px-1 min-[440px]:px-2.5"
              aria-pressed={view === section} aria-controls={`task-detail-${section}`} onClick={() => {
                if (view === section) return;
                setView(section);
                if (body.current) body.current.scrollTop = 0;
              }}>
              <Icon aria-hidden="true" className="hidden h-4 w-4 min-[440px]:block" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{t('task.detail_' + section)}</span>
            </button>
          ))}
        </div>
      </header>
      {error && <p role="alert" className="ui-error mx-4 mt-2">{error}</p>}
      <div ref={body} className="ui-dialog-body min-h-0 flex-1 overflow-y-auto">
        <section id="task-detail-overview" hidden={view !== 'overview'} className="space-y-4">
          <dl className="ui-divider grid grid-cols-2 gap-x-3 gap-y-2.5 border-b pb-4 min-[440px]:grid-cols-3">
            <div className="min-w-0">
              <dt className="ui-label">{t('attachment.assignees')}</dt>
              <dd className="mt-1 break-words">{assigneeNames.length ? new Intl.ListFormat(language).format(assigneeNames) : t('filter.unassigned')}</dd>
            </div>
            <div className="min-w-0">
              <dt className="ui-label">{t('label.due_date')}</dt>
              <dd className="mt-1 break-words">
                {task.dueDate ? <time dateTime={task.dueDate}>{formatDueDate(task.dueDate, language, t)}</time> : t('filter.none')}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="ui-label">{t('label.priority')}</dt>
              <dd className="mt-1"><span className="ui-badge" data-tone={priorityTone[task.priority]}>
                {t('priority.' + task.priority.toLowerCase())}
              </span></dd>
            </div>
          </dl>
          <form onSubmit={saveText} className="space-y-2.5">
            {editable && (
              <label className="ui-label block">{t('label.title')}
                <input required maxLength={240} className="ui-field mt-1" disabled={busy} value={text.title} onChange={event => changeText('title', event.target.value)} />
              </label>
            )}
            <div>
              <label htmlFor="task-description" className="ui-label block">{t('label.description')}</label>
              <textarea id="task-description" rows={3} maxLength={20000} className="ui-field mt-1" readOnly={!editable} disabled={busy}
                value={text.description} onChange={event => changeText('description', event.target.value)} />
            </div>
            {editable && draft && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" disabled={busy || conflict || !draft.title.trim()} className="ui-button ui-button--primary">{t('task.save_content')}</button>
                <button type="button" disabled={busy} onClick={() => setDraft(null)} className="ui-button">{t('task.discard_changes')}</button>
                {conflict && <p role="status" className="ui-badge" data-tone="amber">{t('task.draft_conflict')}</p>}
              </div>
            )}
          </form>

          <ScheduleFields value={schedule} onChange={value => { void changeSchedule(value); }} disabled={!editable || busy} />
          <fieldset disabled={!editable || busy} className="max-w-xs space-y-1">
            <label htmlFor="task-priority" className="ui-label">{t('label.priority')}</label>
            <PrioritySelect id="task-priority" value={task.priority} onChange={priority => { void patch({ priority }); }} />
          </fieldset>

          <section>
            <h3 className="ui-section-title mb-1.5 flex items-center gap-1.5">{t('label.checklist')} <span className="ui-badge" data-tone="blue">{progress}%</span></h3>
            <ul className="space-y-1">
              {checklist.map(item => (
                <li key={item.id}>
                  <button type="button" aria-pressed={item.isCompleted} disabled={busy || task.isDeleted || task.status === Status.TODO}
                    className="ui-check w-full"
                    onClick={() => { void patch({ checklist: checklist.map(entry => entry.id === item.id ? { ...entry, isCompleted: !entry.isCompleted } : entry) }); }}>
                    {item.isCompleted ? <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /> : <span aria-hidden="true" className="h-3.5 w-3.5 shrink-0 rounded-sm border border-[var(--ui-border)]" />}
                    {item.title}
                  </button>
                </li>
              ))}
            </ul>
            {!task.isDeleted && (
              <form onSubmit={addItem} className="mt-2 flex gap-2">
                <input aria-label={t('checklist.item')} required maxLength={240} className="ui-field" value={itemTitle} onChange={event => setItemTitle(event.target.value)} />
                <button type="submit" disabled={busy || !itemTitle.trim()} className="ui-button shrink-0">{t('checklist.add')}</button>
              </form>
            )}
          </section>

          <section>
            <h3 className="ui-section-title mb-1.5">{t('label.tags')}</h3>
            <div className="flex flex-wrap gap-1.5">
              {task.tags.map(tag => (
                <TaskTag key={tag} name={tag} disabled={busy}
                  onRemove={editable ? () => { void patch({ tags: task.tags.filter(value => value !== tag) }); } : undefined} />
              ))}
            </div>
            {editable && (
              <div className="mt-2">
                <label htmlFor="task-tags" className="sr-only">{t('tag.name')}</label>
                <TagPicker id="task-tags" tags={tagOptions} selected={task.tags} disabled={busy}
                  onSelect={name => patch({ tags: [...task.tags, name] })} />
              </div>
            )}
          </section>
        </section>
        <section id="task-detail-collaboration" hidden={view !== 'collaboration'} className="space-y-4">
          <TaskCollaboration task={task} members={members} busy={busy}
            onAssigneesChange={ids => { void patch({ assigneeIds: ids }); }} onUpload={onUpload} />
          <TaskComments task={task} members={members} currentUserId={currentUserId} busy={busy} onPost={onPostComment} />
        </section>
        <section id="task-detail-history" hidden={view !== 'history'} className="space-y-4">
          <TaskActivity task={task} />
          <div>
            <h3 className="ui-section-title mb-1.5">{t('label.tracking')}</h3>
            <ul className="ui-meta space-y-1">
              {events.map(([label, value]) => <li key={label}>{label} · {formatDate(value)}</li>)}
            </ul>
          </div>
        </section>
      </div>
    </dialog>
  );
}
