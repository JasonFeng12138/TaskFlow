import type { AssignableProjectRole, Attachment, CommentPage, NotificationPage, Project, ProjectMember, Task, TaskActivityPage, TaskComment, TaskTemplate, TaskTemplateFields, User, Workspace } from '../types';
import type { Language, Translate } from '../contexts/LanguageContext';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function apiErrorMessage(error: unknown, t: Translate, fallback = 'error.request_failed') {
  if (!(error instanceof ApiError) || typeof error.code !== 'string') return t(fallback);
  return t('error.' + error.code.toLowerCase(), undefined, t(fallback));
}

export type TaskFields = Pick<Task, 'title' | 'description' | 'priority' | 'tags' | 'dueDate' | 'plannedStartDate' | 'checklist' | 'assigneeIds'>;
export type TaskChanges = Partial<TaskFields & Pick<Task, 'status' | 'isDeleted'>> & { beforeTaskId?: string | null };

async function requestResponse(url: string, method = 'GET', data?: object, signal?: AbortSignal) {
  const form = data instanceof FormData;
  const response = await fetch('/api' + url, {
    method,
    credentials: 'same-origin',
    headers: data && !form ? { 'Content-Type': 'application/json' } : undefined,
    body: data ? (form ? data : JSON.stringify(data)) : undefined,
    signal,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiError(
      response.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? 'The request failed.',
    );
  }
  return response;
}

async function request<T>(url: string, method = 'GET', data?: object, signal?: AbortSignal): Promise<T> {
  const response = await requestResponse(url, method, data, signal);
  if (response.status === 204) return undefined as T;
  return response.json();
}

const projectPath = (id: string) => '/projects/' + id;
const taskPath = (projectId: string, taskId: string) => projectPath(projectId) + '/tasks/' + taskId;
const attachmentPath = (projectId: string, taskId: string, id: string) => taskPath(projectId, taskId) + '/attachments/' + id;
const beforeQuery = (before: string | null) => before ? '?before=' + encodeURIComponent(before) : '';

export const api = {
  authConfig: () => request<{ allowSignup: boolean }>('/auth/config'),
  login: (email: string, password: string) => request<User>('/auth/login', 'POST', { email, password }),
  register: (name: string, email: string, password: string) => request<User>('/auth/register', 'POST', { name, email, password }),
  logout: () => request<void>('/auth/logout', 'POST'),
  getWorkspace: () => request<Workspace>('/workspace'),
  listNotifications: (before: string | null, unreadOnly: boolean, signal: AbortSignal) => {
    const params = new URLSearchParams();
    if (before) params.set('before', before);
    if (unreadOnly) params.set('unreadOnly', 'true');
    const query = params.toString();
    return request<NotificationPage>('/notifications' + (query ? '?' + query : ''), 'GET', undefined, signal);
  },
  markAllNotificationsRead: () => request<void>('/notifications/read-all', 'POST'),
  markNotificationRead: (id: string) => request<void>('/notifications/' + id + '/read', 'POST'),
  listTaskTemplates: (signal: AbortSignal) => request<TaskTemplate[]>('/task-templates', 'GET', undefined, signal),
  createTaskTemplate: (values: TaskTemplateFields) => request<TaskTemplate>('/task-templates', 'POST', values),
  deleteTaskTemplate: (id: string) => request<void>('/task-templates/' + id, 'DELETE'),
  createProject: (name: string, description: string) => request<Project>('/projects', 'POST', { name, description }),
  updateProject: (id: string, name: string, description: string) =>
    request<Project>(projectPath(id), 'PATCH', { name, description }),
  weeklyReport: async (projectId: string, start: string, end: string, lang: Language, signal: AbortSignal) => {
    const query = new URLSearchParams({ start, end, lang });
    const response = await requestResponse(projectPath(projectId) + '/reports/weekly?' + query, 'GET', undefined, signal);
    const disposition = response.headers.get('Content-Disposition');
    const filename = disposition?.match(/\bfilename=(?:"([^"]+)"|([^;\s]+))/i);
    return { filename: filename?.[1] ?? filename?.[2] ?? 'taskflow-weekly.csv', file: await response.blob() };
  },
  addMember: (id: string, email: string) =>
    request<ProjectMember>(projectPath(id) + '/members', 'POST', { email }),
  setMemberRole: (id: string, userId: string, role: AssignableProjectRole) =>
    request<ProjectMember>(projectPath(id) + '/members/' + userId, 'PATCH', { role }),
  removeMember: (id: string, userId: string) =>
    request<void>(projectPath(id) + '/members/' + userId, 'DELETE'),
  createTask: (projectId: string, values: TaskFields) =>
    request<Task>(projectPath(projectId) + '/tasks', 'POST', values),
  updateTask: (task: Task, changes: TaskChanges, version = task.version) =>
    request<Task | undefined>(taskPath(task.projectId, task.id), 'PATCH', { ...changes, version }),
  listComments: (projectId: string, taskId: string, before: string | null, signal: AbortSignal) =>
    request<CommentPage>(taskPath(projectId, taskId) + '/comments' + beforeQuery(before), 'GET', undefined, signal),
  addComment: (projectId: string, taskId: string, body: string, mentionedUserIds: string[]) =>
    request<TaskComment>(taskPath(projectId, taskId) + '/comments', 'POST', { body, mentionedUserIds }),
  listTaskActivity: (projectId: string, taskId: string, before: string | null, signal: AbortSignal) =>
    request<TaskActivityPage>(taskPath(projectId, taskId) + '/activity' + beforeQuery(before), 'GET', undefined, signal),
  listAttachments: (projectId: string, taskId: string) =>
    request<Attachment[]>(taskPath(projectId, taskId) + '/attachments'),
  uploadAttachment: (projectId: string, taskId: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return request<Attachment>(taskPath(projectId, taskId) + '/attachments', 'POST', body);
  },
  attachmentUrl: (projectId: string, taskId: string, id: string) =>
    '/api' + attachmentPath(projectId, taskId, id) + '/download',
  attachmentPreviewUrl: (projectId: string, taskId: string, id: string) =>
    '/api' + attachmentPath(projectId, taskId, id) + '/preview',
  readAttachmentPreview: async (projectId: string, taskId: string, id: string, signal: AbortSignal) =>
    (await requestResponse(attachmentPath(projectId, taskId, id) + '/preview', 'GET', undefined, signal)).arrayBuffer(),
};
