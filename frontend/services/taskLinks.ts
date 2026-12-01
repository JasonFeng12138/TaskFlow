import type { Task } from '../types';

export function readTaskLink() {
  const params = new URLSearchParams(window.location.search);
  const projectId = params.get('project');
  const taskId = params.get('task');
  return projectId !== null || taskId !== null ? { projectId, taskId } : null;
}

export function taskLink(task: Pick<Task, 'projectId' | 'id'>) {
  const url = new URL('/', window.location.origin);
  url.searchParams.set('project', task.projectId);
  url.searchParams.set('task', task.id);
  return url.href;
}

export function clearTaskLink() {
  if (!readTaskLink()) return;
  const url = new URL(window.location.href);
  url.searchParams.delete('project');
  url.searchParams.delete('task');
  window.history.replaceState(window.history.state, '', url);
}
