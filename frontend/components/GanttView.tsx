import { useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Task, Status, User, Priority } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { dayMilliseconds, isoDay, localCalendarDay, mondayOf, useCalendarDay } from '../contexts/useCalendarDay';
import Avatar from './Avatar';

const timelineDayCount = 7;
const minimumDayWidth = 6.25;
const dayGrid = { gridTemplateColumns: `repeat(${timelineDayCount}, minmax(${minimumDayWidth}rem, 1fr))` };
const chartWidth = { minWidth: `calc(var(--ui-gantt-task-width) + ${timelineDayCount * minimumDayWidth}rem)` };

function calendarDate(value?: string | null) {
  if (!value) return null;
  const day = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(day) ? day : null;
}

function recordedDate(value?: string | null) {
  if (!value) return null;
  const day = localCalendarDay(new Date(value));
  return Number.isFinite(day) ? day : null;
}

function displaySchedule(task: Task, firstDay: number, lastDay: number, today: number) {
  const planned = calendarDate(task.plannedStartDate);
  const due = calendarDate(task.dueDate);
  const actualStart = recordedDate(task.startedAt);
  // Older tasks can use their recorded start when the timeline has no planned start.
  const start = planned ?? (actualStart !== null && (due === null || actualStart <= due) ? actualStart : null);
  const actualEnd = recordedDate(task.completedAt) ?? today;
  const end = due ?? (planned === null && start !== null ? Math.max(start, actualEnd) : null);
  const from = start ?? end;
  const to = end ?? start;
  if (from === null || to === null || to < firstDay || from > lastDay) return null;
  const gridColumn = ((Math.max(from, firstDay) - firstDay) / dayMilliseconds + 1) + ' / ' +
    ((Math.min(to, lastDay) - firstDay) / dayMilliseconds + 2);
  return {
    kind: start !== null && end !== null ? 'range' as const : due !== null ? 'due' as const : 'start' as const,
    from, to, gridColumn,
  };
}

export default function GanttView({ tasks, users, onTaskClick }: {
  tasks: Task[];
  users: Record<string, User>;
  onTaskClick: (task: Task) => void;
}) {
  const { language, t } = useLanguage();
  const today = useCalendarDay();
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const scrollContainer = useRef<HTMLElement>(null);
  const taskHeader = useRef<HTMLDivElement>(null);
  const todayHeader = useRef<HTMLDivElement>(null);
  const activeDay = selectedDay ?? today;
  const firstDay = mondayOf(activeDay);
  const lastDay = firstDay + (timelineDayCount - 1) * dayMilliseconds;
  const todayColumn = (today - firstDay) / dayMilliseconds + 1;
  const todayInRange = todayColumn >= 1 && todayColumn <= timelineDayCount;
  const format = new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const weekday = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' });
  const weekFormat = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' });
  const dates = Array.from({ length: timelineDayCount }, (_, index) => firstDay + index * dayMilliseconds);
  const visibleRows = tasks.flatMap(task => {
    const position = displaySchedule(task, firstDay, lastDay, today);
    return position ? [{ task, position }] : [];
  });

  function revealToday() {
    const container = scrollContainer.current;
    const names = taskHeader.current;
    const header = todayHeader.current;
    if (!container || !names || !header) return;
    const left = names.getBoundingClientRect().right;
    const right = container.getBoundingClientRect().left + container.clientWidth;
    const cell = header.getBoundingClientRect();
    if (cell.left < left || cell.right > right) {
      container.scrollLeft += (cell.left + cell.right - left - right) / 2;
    }
  }

  useLayoutEffect(revealToday, [today, firstDay]);

  function goTo(day: number | null) {
    if (scrollContainer.current) scrollContainer.current.scrollLeft = 0;
    setSelectedDay(day);
    if (mondayOf(day ?? today) === firstDay) revealToday();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="ui-divider flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-[var(--ui-surface)] px-[var(--ui-page-padding)] py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-0.5">
            <button type="button" className="ui-button ui-button--quiet ui-icon-button"
              aria-label={t('timeline.previous_week')} onClick={() => goTo(activeDay - timelineDayCount * dayMilliseconds)}>
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </button>
            <button type="button" className="ui-button" onClick={() => goTo(null)}>{t('timeline.return_today')}</button>
            <button type="button" className="ui-button ui-button--quiet ui-icon-button"
              aria-label={t('timeline.next_week')} onClick={() => goTo(activeDay + timelineDayCount * dayMilliseconds)}>
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
          <p role="status" className="ui-heading min-w-0 break-words">{weekFormat.formatRange(firstDay, lastDay)}</p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <CalendarDays aria-hidden="true" className="ui-muted h-4 w-4 shrink-0" />
          <input type="date" className="ui-field w-auto max-w-full" aria-label={t('timeline.jump_to_date')} value={isoDay(activeDay)}
            onChange={event => {
              const day = calendarDate(event.target.value);
              if (day !== null) goTo(day);
            }} />
        </div>
      </div>
      {visibleRows.length === 0 && (
        <p className="ui-muted px-[var(--ui-page-padding)] py-4">{t(tasks.length === 0 ? 'timeline.empty' : 'timeline.week_empty')}</p>
      )}
      <section ref={scrollContainer} aria-label={t('view.gantt')} tabIndex={0} className="ui-gantt flex-1 overflow-auto bg-[var(--ui-canvas)]">
        <div className="flex min-h-full flex-col" style={chartWidth}>
          <div className="ui-divider sticky top-0 z-20 flex border-b bg-[var(--ui-surface)]">
            <div ref={taskHeader} className="ui-gantt-task-column ui-label ui-divider flex items-center border-r px-3 sm:px-4">
              {t('label.task_name')}
            </div>
            <div className="grid flex-1" style={dayGrid}>
              {dates.map(day => (
                <div key={day} ref={day === today ? todayHeader : undefined}
                  aria-current={day === today ? 'date' : undefined}
                  className={`ui-label ui-divider relative flex min-h-14 flex-col items-center justify-center gap-0.5 border-r py-2 ${day === today ? 'bg-[var(--ui-selected)]' : ''}`}>
                  <span className="ui-meta">{day === today ? t('timeline.today') + ' · ' + weekday.format(day) : weekday.format(day)}</span>
                  <time dateTime={isoDay(day)} className="ui-section-title">{format.format(day)}</time>
                  {day === today && <span aria-hidden="true" className="absolute bottom-0 left-1/2 h-1.5 w-0.5 -translate-x-1/2 bg-[var(--ui-accent)]" />}
                </div>
              ))}
            </div>
          </div>

          <div className="relative flex-1">
            <div className="divide-y divide-[var(--ui-divider)]">
              {visibleRows.map(({ task, position }) => {
                const tone = task.status === Status.COMPLETED ? 'slate' : task.priority === Priority.HIGH ? 'red' : 'blue';
                const markLabel = position.kind === 'range'
                  ? t('timeline.period', { start: format.format(position.from), end: format.format(position.to) })
                  : t('timeline.' + position.kind + '_on', { date: format.format(position.from) });
                return (
                  <div key={task.id} className="flex bg-[var(--ui-surface)] hover:bg-[var(--ui-hover)]" data-timeline-task={task.id}>
                    <div className="ui-gantt-task-column ui-divider flex items-center gap-2 border-r px-3 sm:px-4">
                      <span className="ui-status-dot" data-tone={tone} aria-hidden="true" />
                      <button type="button" onClick={() => onTaskClick(task)}
                        className="ui-button ui-button--quiet ui-button--small min-w-0 px-1 text-left">
                        <span className="truncate">{task.title}</span>
                      </button>
                    </div>
                    <div className="relative grid h-16 flex-1 items-center" style={dayGrid}>
                      {dates.map((day, index) => (
                        <div key={day} aria-hidden="true" className="ui-divider pointer-events-none h-full border-r"
                          style={{ gridColumn: index + 1, gridRow: 1 }} />
                      ))}
                      <button type="button" onClick={() => onTaskClick(task)} data-tone={tone} data-schedule={position.kind}
                        className="ui-gantt-bar z-[2] mx-1 justify-self-stretch"
                        title={markLabel} aria-label={task.title + ' · ' + markLabel}
                        style={{ gridColumn: position.gridColumn, gridRow: 1 }}>
                        {task.assigneeIds.slice(0, 1).map(id => users[id] &&
                          <Avatar key={id} user={users[id]} className="h-5 w-5 border border-current bg-transparent text-inherit" />)}
                        <span className="truncate">
                          {position.kind === 'range' ? (task.progress ?? 0) + '%' : t('timeline.' + position.kind + '_point')}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {todayInRange && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-[1] grid"
                style={{ ...dayGrid, insetInlineStart: 'var(--ui-gantt-task-width)' }}>
                <div className="relative h-full" style={{ gridColumn: todayColumn }}>
                  <div data-today-marker className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[var(--ui-accent)] shadow-[0_0_0_1px_var(--ui-canvas)]" />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
