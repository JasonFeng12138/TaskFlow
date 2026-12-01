import { dayMilliseconds, isoDay, mondayOf } from '../contexts/useCalendarDay';
import { Status, type Task } from '../types';

export function matchesDueDate(task: Task, scope: string, today: number) {
  const due = task.dueDate;
  if (scope === 'today') return due === isoDay(today);
  if (scope === 'week') {
    const monday = mondayOf(today);
    return Boolean(due && due >= isoDay(monday) && due < isoDay(monday + 7 * dayMilliseconds));
  }
  if (scope === 'overdue') return Boolean(due && due < isoDay(today) && task.status !== Status.COMPLETED && !task.isDeleted);
  if (scope === 'none') return !due;
  return true;
}

export function compareDueDates(left: Task, right: Task) {
  return (left.dueDate ?? '9999-99-99').localeCompare(right.dueDate ?? '9999-99-99');
}
