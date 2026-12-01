import { Router } from 'express';
import { z } from 'zod';
import { projectAccess, taskVisibility } from './access.js';
import { calendarDate } from './calendar.js';
import { transaction } from './db.js';
import { HttpError, idSchema, notFound, parse } from './http.js';
import { comments } from './comments.js';
import { notifyTaskMembers } from './notifications.js';
import { recordTaskChanges, taskActivity } from './task-activity.js';
import { taskContent, taskTitle } from './task-content.js';

const statusSchema = z.enum(['TODO', 'IN_PROGRESS', 'COMPLETED']);
const itemSchema = z.strictObject({
  id: z.string().min(1).max(100),
  title: taskTitle,
  isCompleted: z.boolean(),
});
const editable = taskContent.extend({
  dueDate: calendarDate.nullable(),
  plannedStartDate: calendarDate.nullable(),
  checklist: z.array(itemSchema).max(100)
    .refine(items => new Set(items.map(item => item.id)).size === items.length, 'Checklist item IDs must be unique.'),
  assigneeIds: z.array(idSchema).max(50),
});
const newTask = editable.partial().required({ title: true });
const taskPatch = editable.partial().extend({
  version: z.int().positive(),
  status: statusSchema.optional(),
  beforeTaskId: idSchema.nullable().optional(),
  isDeleted: z.boolean().optional(),
}).refine(value => Object.keys(value).length > 1, 'Provide at least one change.')
  .refine(value => !(value.status && value.checklist), 'Update status and checklist separately.');

export const taskProjection = [
  't.*',
  "to_char(t.due_date, 'YYYY-MM-DD') AS due_day",
  "to_char(t.planned_start_date, 'YYYY-MM-DD') AS planned_start_day",
  'ARRAY(SELECT a.user_id FROM task_assignees a WHERE a.task_id = t.id ORDER BY a.user_id) AS assignees',
  '(SELECT count(*)::int FROM attachments f WHERE f.task_id = t.id) AS files',
  '(SELECT count(*)::int FROM task_comments c WHERE c.task_id = t.id) AS comments',
].join(', ');

export function taskView(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    createdById: row.created_by,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    tags: row.tags,
    dueDate: row.due_day,
    plannedStartDate: row.planned_start_day,
    checklist: row.checklist,
    assigneeIds: row.assignees,
    position: row.visible_position,
    version: row.version,
    progress: row.progress,
    completed: row.status === 'COMPLETED',
    attachmentCount: row.files,
    commentCount: row.comments,
    isDeleted: Boolean(row.archived_at),
    isReopened: Boolean(row.reopened_at),
    createdAt: row.created_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    reopenedAt: row.reopened_at,
    lastCompletedAt: row.last_completed_at,
  };
}

async function readTask(client, projectId, taskId, userId, role) {
  const { rows: [row] } = await client.query(
    `SELECT ${taskProjection}, (
       SELECT count(*)::int FROM tasks p WHERE p.project_id = t.project_id AND p.status = t.status
       AND (p.archived_at IS NULL) = (t.archived_at IS NULL)
       AND (p.position, p.id) < (t.position, t.id) AND ${taskVisibility('p', '$3', '$4')}
     ) AS visible_position
     FROM tasks t WHERE t.project_id = $1 AND t.id = $2 AND ${taskVisibility('t', '$3', '$4')}`,
    [projectId, taskId, userId, role],
  );
  return row;
}

async function positionAtEnd(client, projectId, status) {
  const { rows: [row] } = await client.query(
    'SELECT coalesce(max(position) + 1, 0) AS position FROM tasks WHERE project_id = $1 AND status = $2 AND archived_at IS NULL',
    [projectId, status],
  );
  return row.position;
}

async function placeTask(client, projectId, taskId, status, before, userId, role) {
  const { rows } = await client.query(
    `SELECT t.id, ${taskVisibility('t', '$4', '$5')} AS visible
     FROM tasks t WHERE t.project_id = $1 AND t.status = $2 AND t.archived_at IS NULL AND t.id <> $3
     ORDER BY t.position, t.id`,
    [projectId, status, taskId, userId, role],
  );
  const ids = rows.map(row => row.id);
  const target = before == null ? ids.length : rows.findIndex(row => row.id === before && row.visible);
  if (target === -1) throw new HttpError(409, 'STALE_POSITION', 'The destination changed. Refresh and try again.');
  ids.splice(target, 0, taskId);
  await client.query(
    'UPDATE tasks t SET position = (u.n - 1)::int FROM unnest($1::uuid[]) WITH ORDINALITY AS u(id, n) WHERE t.id = u.id AND t.position <> (u.n - 1)::int',
    [ids],
  );
  return target;
}

async function replaceAssignees(client, projectId, taskId, ids) {
  const uniqueIds = [...new Set(ids.map(id => id.toLowerCase()))].sort();
  const { rowCount } = await client.query(
    'SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = ANY($2::uuid[])', [projectId, uniqueIds],
  );
  if (rowCount !== uniqueIds.length) throw new HttpError(400, 'INVALID_ASSIGNEE', 'Assignees must belong to the project.');
  await client.query('DELETE FROM task_assignees WHERE task_id = $1', [taskId]);
  await client.query(
    'INSERT INTO task_assignees (task_id, project_id, user_id) SELECT $1, $2, id FROM unnest($3::uuid[]) AS ids(id)',
    [taskId, projectId, uniqueIds],
  );
  return uniqueIds;
}

function lifecycle(task, change) {
  const now = new Date();
  let status = change.status ?? task.status;
  let checklist = change.checklist ?? task.checklist;
  const completeChecklist = checklist.length > 0 && checklist.every(item => item.isCompleted);
  if (change.checklist && !change.status) {
    if (completeChecklist) status = 'COMPLETED';
    else if (task.status === 'COMPLETED') status = 'IN_PROGRESS';
  }
  if (status === 'TODO' && task.status !== 'TODO') {
    throw new HttpError(400, 'INVALID_TRANSITION', 'Started tasks cannot be moved back to To Do.');
  }
  if (status === 'COMPLETED') {
    checklist = checklist.map(item => ({ ...item, isCompleted: true }));
  } else if (task.status === 'COMPLETED' && completeChecklist) {
    checklist = checklist.map(item => ({ ...item, isCompleted: false }));
  }
  const reopened = task.status === 'COMPLETED' && status !== 'COMPLETED';
  const count = checklist.filter(item => item.isCompleted).length;
  return {
    status,
    checklist,
    progress: status === 'COMPLETED' ? 100 : Math.floor(count * 100 / (checklist.length || 1)),
    startedAt: task.started_at ?? (status !== 'TODO' ? now : null),
    completedAt: status === 'COMPLETED' ? (task.completed_at ?? now) : null,
    reopenedAt: reopened ? now : task.reopened_at,
    lastCompletedAt: reopened ? task.completed_at : task.last_completed_at,
  };
}

export const tasks = Router({ mergeParams: true });
tasks.use('/:taskId/comments', comments);
tasks.use('/:taskId/activity', taskActivity);

function checkSchedule(start, due) {
  if (start && due && start > due) {
    throw new HttpError(400, 'INVALID_SCHEDULE', 'The planned start date must be on or before the due date.');
  }
}

tasks.post('/', async (req, res) => {
  const projectId = parse(idSchema, req.params.projectId);
  const input = parse(newTask, req.body);
  const task = await transaction(async client => {
    const role = await projectAccess(client, projectId, req.user.id, { lock: true });
    checkSchedule(input.plannedStartDate, input.dueDate);
    const position = await positionAtEnd(client, projectId, 'TODO');
    const checklist = (input.checklist ?? []).map(item => ({ ...item, isCompleted: false }));
    const { rows: [row] } = await client.query(
      'INSERT INTO tasks (project_id, title, description, priority, tags, due_date, checklist, position, planned_start_date, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id',
      [projectId, input.title, input.description ?? '', input.priority ?? 'MEDIUM',
        [...new Set(input.tags ?? [])], input.dueDate ?? null, JSON.stringify(checklist), position, input.plannedStartDate ?? null, req.user.id],
    );
    const assignees = input.assigneeIds?.length
      ? await replaceAssignees(client, projectId, row.id, input.assigneeIds) : [];
    await notifyTaskMembers(client, row.id, req.user.id, 'ASSIGNMENT', assignees);
    await recordTaskChanges(client, row.id, req.user.id,
      { status: 'TODO', dueDate: null, archived: false, assignees: [] },
      { status: 'TODO', dueDate: input.dueDate ?? null, archived: false, assignees },
    );
    return taskView(await readTask(client, projectId, row.id, req.user.id, role));
  });
  res.status(201).json(task);
});

tasks.patch('/:taskId', async (req, res) => {
  const projectId = parse(idSchema, req.params.projectId);
  const taskId = parse(idSchema, req.params.taskId);
  const change = parse(taskPatch, req.body);
  const updated = await transaction(async client => {
    const role = await projectAccess(client, projectId, req.user.id, { lock: true });
    const previous = await readTask(client, projectId, taskId, req.user.id, role);
    if (!previous) throw notFound();
    if (previous.version !== change.version) {
      throw new HttpError(409, 'VERSION_CONFLICT', 'This task was changed by another session. Refresh and try again.');
    }
    if (previous.archived_at && (change.isDeleted !== false || Object.keys(change).length !== 2)) {
      throw new HttpError(409, 'TASK_ARCHIVED', 'Restore the task before editing.');
    }
    const due = change.dueDate === undefined ? previous.due_day : change.dueDate;
    const start = change.plannedStartDate === undefined ? previous.planned_start_day : change.plannedStartDate;
    checkSchedule(start, due);
    const next = lifecycle(previous, change);
    const archivedAt = change.isDeleted === true ? (previous.archived_at ?? new Date()) : null;
    let position = previous.position;
    if (!archivedAt && (previous.archived_at || next.status !== previous.status || change.beforeTaskId !== undefined)) {
      position = await placeTask(client, projectId, taskId, next.status, change.beforeTaskId, req.user.id, role);
    }
    const assignees = change.assigneeIds
      ? await replaceAssignees(client, projectId, taskId, change.assigneeIds) : previous.assignees;
    await client.query(
      'UPDATE tasks SET title=$2, description=$3, priority=$4, tags=$5, due_date=$6, checklist=$7, status=$8, position=$9, progress=$10, started_at=$11, completed_at=$12, reopened_at=$13, last_completed_at=$14, archived_at=$15, planned_start_date=$16, version=version+1, updated_at=now() WHERE id=$1',
      [taskId, change.title ?? previous.title, change.description ?? previous.description, change.priority ?? previous.priority,
        change.tags ? [...new Set(change.tags)] : previous.tags, due,
        JSON.stringify(next.checklist), next.status, position, next.progress, next.startedAt, next.completedAt, next.reopenedAt,
        next.lastCompletedAt, archivedAt, start],
    );
    await notifyTaskMembers(client, taskId, req.user.id, 'ASSIGNMENT', assignees.filter(id => !previous.assignees.includes(id)));
    await recordTaskChanges(client, taskId, req.user.id,
      { status: previous.status, dueDate: previous.due_day, archived: Boolean(previous.archived_at), assignees: previous.assignees },
      { status: next.status, dueDate: due, archived: Boolean(archivedAt), assignees },
    );
    const current = await readTask(client, projectId, taskId, req.user.id, role);
    return current ? taskView(current) : null;
  });
  if (!updated) return res.status(204).end();
  res.json(updated);
});
