import { useState, type ReactNode } from 'react';
import { AlertCircle, BarChart3, CalendarClock, CheckCircle2, ChevronDown, Clock, Download, ListTodo, TrendingUp, Users } from 'lucide-react';
import { useCalendarDay } from '../contexts/useCalendarDay';
import { useLanguage } from '../contexts/LanguageContext';
import { formatDueDate, priorityTone } from '../contexts/presentation';
import { compareDueDates, matchesDueDate } from '../services/taskDates';
import { Priority, Status, type ProjectMember, type Task, type Workspace } from '../types';
import Avatar from './Avatar';
import WeeklyReportDialog from './WeeklyReportDialog';

export default function Dashboard({ workspace, onOpenTask, onOpenMyTasks, onOpenProjectList }: {
  workspace: Workspace;
  onOpenTask: (task: Task) => void;
  onOpenMyTasks: () => void;
  onOpenProjectList: (id: string) => void;
}) {
  const { language, t } = useLanguage();
  const [view, setView] = useState<'personal' | 'project'>('project');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [reportProjectId, setReportProjectId] = useState<string | null>(null);
  const today = useCalendarDay();
  const { currentUser, projects, membersByProject, tasks, users } = workspace;
  const owned = projects.filter(project => project.role === 'OWNER');
  const ownerProject = view === 'project' ? owned.find(project => project.id === projectId) ?? owned[0] : undefined;
  const scoped = tasks.filter(task => !task.isDeleted && (ownerProject
    ? task.projectId === ownerProject.id
    : task.assigneeIds.includes(currentUser.id)));
  const pending = scoped.filter(task => task.status !== Status.COMPLETED);
  const completed = scoped.length - pending.length;
  const overdue = pending.filter(task => matchesDueDate(task, 'overdue', today));
  const dueToday = pending.filter(task => matchesDueDate(task, 'today', today));
  const urgentIds = new Set([...overdue, ...dueToday].map(task => task.id));
  const otherPending = ownerProject ? [] : pending.filter(task => !urgentIds.has(task.id));
  const completion = scoped.length ? Math.round(completed * 100 / scoped.length) : 0;
  const projectNames = Object.fromEntries(projects.map(project => [project.id, project.name]));
  const assigneeFormat = new Intl.ListFormat(language);
  const emptyMessage = ownerProject
    ? scoped.length === 0 && t('dashboard.no_project_tasks')
    : pending.length === 0 && t('dashboard.no_pending');

  function taskContext(task: Task) {
    if (!ownerProject) return projectNames[task.projectId];
    const names = task.assigneeIds.flatMap(id => users[id] ? [users[id].name] : []);
    return names.length ? assigneeFormat.format(names) : t('filter.unassigned');
  }

  return (
    <main className="ui-page min-h-0 flex-1 overflow-y-auto">
      <div className="max-w-6xl space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          {owned.length ? (
            <div role="group" aria-label={t('dashboard.view')}
              className="ui-surface grid w-full grid-cols-2 gap-1 p-1 sm:w-auto">
              <button type="button" className="ui-button ui-button--quiet min-w-0 break-words"
                aria-pressed={!ownerProject} onClick={() => setView('personal')}>
                {t('dashboard.personal')}
              </button>
              <button type="button" className="ui-button ui-button--quiet min-w-0 break-words"
                aria-pressed={Boolean(ownerProject)} onClick={() => setView('project')}>
                {t('dashboard.project_progress')}
              </button>
            </div>
          ) : <h2 className="ui-heading">{t('dashboard.personal')}</h2>}
          {ownerProject && (
            <div className="flex w-full min-w-0 flex-wrap items-end gap-2 sm:w-auto">
              <label className="ui-label block min-w-0 flex-1 basis-44 sm:w-64 sm:flex-none">
                {t('filter.project')}
                <span className="ui-select mt-1">
                  <select className="ui-field truncate" value={ownerProject.id}
                    onChange={event => setProjectId(event.target.value)}>
                    {owned.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
                  </select>
                  <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
                </span>
              </label>
              <button type="button" className="ui-button max-w-full" aria-haspopup="dialog"
                onClick={() => setReportProjectId(ownerProject.id)}>
                <Download aria-hidden="true" className="h-4 w-4" />{t('report.export')}
              </button>
            </div>
          )}
        </div>

        <section className="ui-surface min-w-0">
          <header className="ui-divider flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-3 py-2">
            <h2 className="ui-heading">{t('dashboard.urgent_queue')}</h2>
            <button type="button" className="ui-button ui-button--quiet"
              onClick={ownerProject ? () => onOpenProjectList(ownerProject.id) : onOpenMyTasks}>
              {t(ownerProject ? 'dashboard.open_project_list' : 'dashboard.open_my_tasks')}
            </button>
          </header>
          {emptyMessage ? <p className="ui-muted px-3 py-4">{emptyMessage}</p> : (
            <div className="grid divide-y divide-[var(--ui-divider)] md:grid-cols-2 md:divide-x md:divide-y-0">
              <UrgentTaskGroup title={t('dashboard.overdue_queue')} tone="red" tasks={overdue}
                emptyMessage={t('dashboard.no_overdue')} taskContext={taskContext} onOpenTask={onOpenTask} />
              <UrgentTaskGroup title={t('filter.today')} tone="amber" tasks={dueToday}
                emptyMessage={t('dashboard.no_due_today')} taskContext={taskContext} onOpenTask={onOpenTask} />
            </div>
          )}
        </section>

        <section>
          <h2 className="ui-section-title mb-2">{t('dashboard.stats')}</h2>
          <dl className="ui-surface grid grid-cols-2 gap-x-2 px-3 sm:grid-cols-4">
            {ownerProject ? (
              <>
                <Stat title={t('dashboard.total_tasks')} value={scoped.length} icon={<BarChart3 aria-hidden="true" className="h-4 w-4" />} tone="slate" />
                <Stat title={t('dashboard.active')} value={pending.filter(task => task.status === Status.IN_PROGRESS).length}
                  icon={<Clock aria-hidden="true" className="h-4 w-4" />} tone="blue" />
                <Stat title={t('filter.overdue')} value={overdue.length} icon={<AlertCircle aria-hidden="true" className="h-4 w-4" />} tone="red" />
                <Stat title={t('dashboard.success_rate')} value={completion + '%'} icon={<TrendingUp aria-hidden="true" className="h-4 w-4" />} tone="green" />
              </>
            ) : (
              <>
                <Stat title={t('filter.open')} value={pending.length} icon={<ListTodo aria-hidden="true" className="h-4 w-4" />} tone="slate" />
                <Stat title={t('filter.today')} value={dueToday.length} icon={<CalendarClock aria-hidden="true" className="h-4 w-4" />} tone="amber" />
                <Stat title={t('filter.overdue')} value={overdue.length} icon={<AlertCircle aria-hidden="true" className="h-4 w-4" />} tone="red" />
                <Stat title={t('dashboard.completed')} value={completed} icon={<CheckCircle2 aria-hidden="true" className="h-4 w-4" />} tone="green" />
              </>
            )}
          </dl>
        </section>

        {ownerProject && (
          <div className="grid gap-3 xl:grid-cols-2 xl:items-start">
            <TeamWorkload members={membersByProject[ownerProject.id] ?? []} pending={pending} overdue={overdue} />
            {scoped.length > 0 && <PriorityBreakdown tasks={scoped} />}
          </div>
        )}
        {otherPending.length > 0 && (
          <section className="ui-surface min-w-0 px-3 py-2">
            <h2 className="ui-section-title">{t('dashboard.pending_queue')}</h2>
            <TaskPreview tasks={otherPending} limit={6} taskContext={taskContext} onOpenTask={onOpenTask} />
          </section>
        )}
      </div>
      {ownerProject && reportProjectId === ownerProject.id && (
        <WeeklyReportDialog key={ownerProject.id} project={ownerProject} today={today} onClose={() => setReportProjectId(null)} />
      )}
    </main>
  );
}

type TaskPreviewProps = {
  tasks: Task[];
  taskContext: (task: Task) => string | undefined;
  onOpenTask: (task: Task) => void;
};

function UrgentTaskGroup({ title, tone, emptyMessage, tasks, taskContext, onOpenTask }: TaskPreviewProps & {
  title: string;
  tone: 'red' | 'amber';
  emptyMessage: string;
}) {
  return (
    <section className="min-w-0 px-3 py-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="ui-section-title flex items-center gap-2">
          <span aria-hidden="true" className="ui-status-dot" data-tone={tasks.length ? tone : 'slate'} />
          {title}
        </h3>
        {tasks.length > 0 && <span className="ui-meta tabular-nums">{tasks.length}</span>}
      </header>
      {tasks.length > 0
        ? <TaskPreview tasks={tasks} limit={3} taskContext={taskContext} onOpenTask={onOpenTask} />
        : <p className="ui-meta mt-2">{emptyMessage}</p>}
    </section>
  );
}

function TaskPreview({ tasks, limit, taskContext, onOpenTask }: TaskPreviewProps & { limit: number }) {
  const { language, t } = useLanguage();
  const queue = [...tasks].sort((left, right) => compareDueDates(left, right) || left.title.localeCompare(right.title, language)).slice(0, limit);
  return (
    <ul className="mt-1 divide-y divide-[var(--ui-divider)]">
      {queue.map(task => {
        const context = taskContext(task);
        return (
          <li key={task.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1">
            <div className="min-w-0 flex-1 basis-40">
              <button type="button" onClick={() => onOpenTask(task)} className="ui-button ui-button--quiet ui-task-link">
                {task.title}
              </button>
              {context && <p className="ui-meta break-words px-1">{context}</p>}
            </div>
            {task.dueDate && <time className="ui-meta max-w-full break-words px-1" dateTime={task.dueDate}>
              {formatDueDate(task.dueDate, language, t)}
            </time>}
          </li>
        );
      })}
    </ul>
  );
}

function TeamWorkload({ members, pending, overdue }: { members: ProjectMember[]; pending: Task[]; overdue: Task[] }) {
  const { language, t } = useLanguage();
  const counts = new Map<string, number>();
  const overdueCounts = new Map<string, number>();
  for (const task of pending) {
    for (const id of task.assigneeIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  for (const task of overdue) {
    for (const id of task.assigneeIds) overdueCounts.set(id, (overdueCounts.get(id) ?? 0) + 1);
  }
  const workload = members.map(member => ({ member, count: counts.get(member.id) ?? 0, late: overdueCounts.get(member.id) ?? 0 }))
    .sort((left, right) => right.count - left.count || left.member.name.localeCompare(right.member.name, language));
  const unassigned = pending.filter(task => task.assigneeIds.length === 0).length;
  return (
    <section className="ui-surface min-w-0">
      <header className="ui-divider flex min-h-11 items-center gap-2 border-b px-3 py-2">
        <Users aria-hidden="true" className="ui-muted h-4 w-4" />
        <h2 className="ui-section-title">{t('dashboard.team_workload')}</h2>
      </header>
      <ul className="divide-y divide-[var(--ui-divider)] px-3">
        {workload.map(({ member, count, late }) => (
          <li key={member.id} className="flex flex-wrap items-center gap-2 py-2">
            <Avatar user={member} />
            <span className="min-w-0 flex-1 break-words font-medium">{member.name}</span>
            <span className="ui-badge tabular-nums" data-tone="blue">{t('dashboard.pending_count', { count })}</span>
            {late > 0 && <span className="ui-badge tabular-nums" data-tone="red">{t('dashboard.overdue_count', { count: late })}</span>}
          </li>
        ))}
      </ul>
      {unassigned > 0 && <p className="ui-meta ui-divider border-t px-3 py-2">{t('dashboard.unassigned_count', { count: unassigned })}</p>}
    </section>
  );
}

function PriorityBreakdown({ tasks }: { tasks: Task[] }) {
  const { t } = useLanguage();
  return (
    <section className="ui-surface p-3">
      <h2 className="ui-section-title mb-2">{t('dashboard.priority_level')}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {Object.values(Priority).map(priority => {
          const count = tasks.filter(task => task.priority === priority).length;
          const percentage = Math.round(count * 100 / tasks.length);
          return (
            <div key={priority} data-tone={priorityTone[priority]} className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="ui-badge">{t('priority.' + priority.toLowerCase())}</span>
                <span className="ui-meta tabular-nums">{t('filter.results', { count })}</span>
              </div>
              <div className="ui-progress" aria-hidden="true"><div style={{ width: percentage + '%' }} /></div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Stat({ title, value, icon, tone }: { title: string; value: string | number; icon: ReactNode; tone: string }) {
  return (
    <div className="min-w-0 py-2">
      <dt className="ui-label break-words">{title}</dt>
      <dd className="ui-heading mt-1 flex items-center gap-2 tabular-nums">
        <span className="ui-badge grid h-6 w-6 shrink-0 place-items-center p-0" data-tone={tone}>{icon}</span>
        {value}
      </dd>
    </div>
  );
}
