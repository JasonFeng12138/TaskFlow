import { Archive, MessageSquare, Paperclip, Clock } from 'lucide-react';
import { Status, Task, User } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { formatDueDate, priorityTone, statusTone } from '../contexts/presentation';
import { matchesDueDate } from '../services/taskDates';
import Avatar from './Avatar';
import type { ReactNode } from 'react';

export default function ListView({ tasks, users, today, onClickTask, toolbar, projectNames, emptyMessage }: {
  tasks: Task[];
  users: Record<string, User>;
  today: number;
  onClickTask?: (task: Task) => void;
  toolbar?: ReactNode;
  projectNames?: Record<string, string>;
  emptyMessage?: string;
}) {
  const { language, t } = useLanguage();
  const assigneeFormat = new Intl.ListFormat(language);
  const deletedCount = tasks.filter(task => task.isDeleted).length;
  const TaskTitle = onClickTask ? 'button' : 'span';
  const titleClass = onClickTask ? 'ui-button ui-button--quiet ui-task-link' : 'font-medium';

  return (
    <div className="ui-page min-h-0 flex-1 overflow-auto">
      {toolbar}
      {!toolbar && deletedCount > 0 && (
        <p className="ui-meta mb-2 flex items-center gap-1.5">
          <Archive aria-hidden="true" className="h-3.5 w-3.5" />
          {t('list.archive_summary', { total: tasks.length, archived: deletedCount })}
        </p>
      )}
      {tasks.length === 0 ? <p className="ui-surface ui-muted px-4 py-5">{emptyMessage ?? t('filter.empty')}</p> : (
        <div className="ui-surface ui-task-list overflow-x-auto">
          <table role="table" className="ui-table ui-task-table">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">{t('label.task_name')}</th>
                {projectNames && <th role="columnheader" scope="col">{t('filter.project')}</th>}
                <th role="columnheader" scope="col">{t('label.status')}</th>
                <th role="columnheader" scope="col">{t('label.priority')}</th>
                <th role="columnheader" scope="col">{t('label.assignees')}</th>
                <th role="columnheader" scope="col">{t('label.due_date')}</th>
                <th role="columnheader" scope="col">{t('label.meta')}</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {tasks.map(task => {
                const names = task.assigneeIds.flatMap(id => users[id] ? [users[id].name] : []);
                const overdue = matchesDueDate(task, 'overdue', today);
                const dueToday = !task.isDeleted && task.status !== Status.COMPLETED && matchesDueDate(task, 'today', today);
                const showActivity = task.commentCount > 0 || task.attachmentCount > 0 || task.isDeleted;
                return (
                  <tr key={task.id} role="row" onClick={onClickTask ? () => onClickTask(task) : undefined}
                    className={onClickTask ? 'cursor-pointer' : undefined}>
                    <td role="cell" className="ui-task-table__title">
                      <TaskTitle type={onClickTask ? 'button' : undefined} className={titleClass}>
                        <span className={task.status === Status.COMPLETED && !task.isDeleted ? 'line-through' : undefined}>
                          {task.title}
                        </span>
                      </TaskTitle>
                    </td>
                    {projectNames && <td role="cell" className="ui-task-table__project break-words">{projectNames[task.projectId]}</td>}
                    <td role="cell">
                      <span className="ui-badge whitespace-nowrap" data-tone={task.isDeleted ? 'slate' : statusTone[task.status]}>
                        <span aria-hidden="true" className="ui-status-dot" />
                        {t(task.isDeleted ? 'status.archived' : 'status.' + task.status.toLowerCase())}
                      </span>
                    </td>
                    <td role="cell">
                      <span className="ui-badge" data-tone={priorityTone[task.priority]}>
                        {t('priority.' + task.priority.toLowerCase())}
                      </span>
                    </td>
                    <td role="cell">
                      <span aria-hidden="true" className="ui-task-table__label ui-label">{t('label.assignees')}</span>
                      <span className="ui-meta flex min-w-0 items-center gap-1.5 break-words">
                        {users[task.assigneeIds[0]] && <span aria-hidden="true"><Avatar user={users[task.assigneeIds[0]]} /></span>}
                        <span className="min-w-0 break-words">{names.length ? assigneeFormat.format(names) : t('filter.unassigned')}</span>
                      </span>
                    </td>
                    <td role="cell">
                      <span aria-hidden="true" className="ui-task-table__label ui-label">{t('label.due_date')}</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="ui-meta inline-flex items-center gap-1">
                          <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                          {task.dueDate ? <time dateTime={task.dueDate}>{formatDueDate(task.dueDate, language, t)}</time> : t('filter.none')}
                        </span>
                        {overdue && <span className="ui-badge" data-tone="red">{t('filter.overdue')}</span>}
                        {dueToday && <span className="ui-badge" data-tone="amber">{t('filter.today')}</span>}
                      </div>
                    </td>
                    <td role="cell" className="ui-task-table__activity">
                      {showActivity && <span className="ui-meta flex flex-wrap items-center gap-2">
                        {task.commentCount > 0 && (
                          <span className="inline-flex items-center gap-1"><MessageSquare aria-hidden="true" className="h-3.5 w-3.5" />{task.commentCount}</span>
                        )}
                        {task.attachmentCount > 0 && (
                          <span className="inline-flex items-center gap-1" title={t('attachment.title')}><Paperclip aria-hidden="true" className="h-3.5 w-3.5" />{task.attachmentCount}</span>
                        )}
                        {task.isDeleted && <Archive aria-hidden="true" className="h-3.5 w-3.5" />}
                      </span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
