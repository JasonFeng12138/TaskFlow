import { Archive, Paperclip, MessageSquare, Flag, CheckCircle2, Clock } from 'lucide-react';
import type { DraggableProvided } from '@hello-pangea/dnd';
import { Task, User, Priority, Status } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { formatDueDate, priorityTone } from '../contexts/presentation';
import { matchesDueDate } from '../services/taskDates';
import Avatar from './Avatar';
import TaskTag from './TaskTag';

export default function TaskCard({ task, users, busy, today, draggable, isDragging, onClick, onArchive }: {
  task: Task;
  users: Record<string, User>;
  busy: boolean;
  today: number;
  draggable: DraggableProvided;
  isDragging: boolean;
  onClick: (task: Task) => void;
  onArchive: (task: Task) => void;
}) {
  const { language, t } = useLanguage();
  const assignees = task.assigneeIds.map(id => users[id]).filter(Boolean);
  const completed = task.status === Status.COMPLETED;
  const highPriority = !completed && task.priority === Priority.HIGH;
  const overdue = matchesDueDate(task, 'overdue', today);
  const dueToday = !completed && matchesDueDate(task, 'today', today);
  const assigneeNames = new Intl.ListFormat(language).format(assignees.map(user => user.name));
  const dueDate = task.dueDate ? formatDueDate(task.dueDate, language, t) : t('filter.none');
  return (
    <div ref={draggable.innerRef} {...draggable.draggableProps}
      style={{ ...draggable.draggableProps.style, opacity: isDragging ? 0.9 : 1 }}
      onClick={() => onClick(task)} className="ui-surface ui-card relative mb-2.5 cursor-pointer">
      <div {...draggable.dragHandleProps} onKeyDown={event => {
        if (event.key === 'Enter' && !event.defaultPrevented && !event.nativeEvent.isComposing) {
          event.preventDefault();
          if (!event.repeat) onClick(task);
        }
      }}>
        <h4 className={`ui-section-title flex min-h-6 items-start gap-1.5 pe-9 ${completed ? 'line-through' : ''}`}>
          {completed && <CheckCircle2 aria-hidden="true" data-tone="green" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-fg)]" />}
          <span className="min-w-0 break-words">{task.title}</span>
        </h4>
        {task.description && <p className="ui-muted mt-1.5 line-clamp-2 break-words">{task.description}</p>}
        {(task.tags.length > 0 || highPriority) && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            {highPriority && <span className="ui-badge" data-tone={priorityTone[task.priority]}>
              <Flag aria-hidden="true" className="h-3 w-3" />{t('priority.high')}
            </span>}
            {task.tags.map(tag => <TaskTag key={tag} name={tag} />)}
          </div>
        )}
        {task.progress !== undefined && task.progress > 0 && task.progress < 100 && (
          <div className="ui-progress mt-2.5" data-tone="blue">
            <div style={{ width: task.progress + '%' }} />
          </div>
        )}
        <div className="ui-divider ui-meta mt-3 space-y-1.5 border-t pt-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {assignees[0] && <span aria-hidden="true"><Avatar user={assignees[0]} /></span>}
            <span className="min-w-0 truncate" title={assigneeNames || undefined}>{assigneeNames || t('filter.unassigned')}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1">
                <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                {task.dueDate ? <time dateTime={task.dueDate}>{dueDate}</time> : dueDate}
              </span>
              {overdue && <span className="ui-badge" data-tone="red">{t('filter.overdue')}</span>}
              {dueToday && <span className="ui-badge" data-tone="amber">{t('filter.today')}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {task.commentCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <MessageSquare aria-hidden="true" className="h-3.5 w-3.5" />{task.commentCount}
                </span>
              )}
              {task.attachmentCount > 0 && (
                <span className="inline-flex items-center gap-1" title={t('attachment.title')}>
                  <Paperclip aria-hidden="true" className="h-3.5 w-3.5" />{task.attachmentCount}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
      <button type="button" disabled={busy} aria-label={t('task.archive')} title={t('task.archive')}
        onClick={event => { event.stopPropagation(); onArchive(task); }}
        className="ui-button ui-button--quiet ui-button--small ui-icon-button absolute end-2.5 top-2.5">
        <Archive aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
