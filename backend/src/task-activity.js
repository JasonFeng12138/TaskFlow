import { Router } from 'express';
import { taskAccess } from './access.js';
import { transaction } from './db.js';
import { idSchema, parse } from './http.js';

const pageSize = 30;

export async function recordTaskChanges(client, taskId, actorId, previous, next) {
  const changes = {};
  for (const field of ['status', 'dueDate', 'archived']) {
    if (previous[field] !== next[field]) changes[field] = { from: previous[field], to: next[field] };
  }
  if (previous.assignees.length !== next.assignees.length ||
      previous.assignees.some((id, index) => id !== next.assignees[index])) {
    const { rows } = await client.query(
      'SELECT id, display_name AS name FROM users WHERE id = ANY($1::uuid[])',
      [[...new Set([...previous.assignees, ...next.assignees])]],
    );
    const names = new Map(rows.map(row => [row.id, row]));
    changes.assignees = { from: previous.assignees.map(id => names.get(id)), to: next.assignees.map(id => names.get(id)) };
  }
  if (Object.keys(changes).length) {
    await client.query(
      'INSERT INTO task_activity (task_id, actor_id, changes) VALUES ($1, $2, $3)',
      [taskId, actorId, changes],
    );
  }
}

export async function recordMemberRemoval(client, projectId, memberId, actorId) {
  await client.query(
    `INSERT INTO task_activity (task_id, actor_id, changes)
     SELECT a.task_id, $3, jsonb_build_object('assignees', jsonb_build_object(
       'from', jsonb_agg(jsonb_build_object('id', u.id, 'name', u.display_name) ORDER BY u.id),
       'to', coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.display_name) ORDER BY u.id)
         FILTER (WHERE a.user_id <> $2), '[]'::jsonb)
     ))
     FROM task_assignees a JOIN users u ON u.id = a.user_id
     WHERE a.project_id = $1 AND a.task_id IN
       (SELECT task_id FROM task_assignees WHERE project_id = $1 AND user_id = $2)
     GROUP BY a.task_id`,
    [projectId, memberId, actorId],
  );
}

export const taskActivity = Router({ mergeParams: true });

taskActivity.get('/', async (req, res) => {
  const projectId = parse(idSchema, req.params.projectId);
  const taskId = parse(idSchema, req.params.taskId);
  const before = parse(idSchema.optional(), req.query.before) ?? null;
  const { rows } = await transaction(async client => {
    await taskAccess(client, projectId, taskId, req.user.id);
    return client.query(
      `SELECT a.id, a.created_at, a.changes, u.display_name
       FROM task_activity a LEFT JOIN users u ON u.id = a.actor_id
       WHERE a.task_id = $1 AND ($2::uuid IS NULL OR (a.created_at, a.id) <
         (SELECT created_at, id FROM task_activity WHERE id = $2 AND task_id = $1))
       ORDER BY a.created_at DESC, a.id DESC LIMIT $3`,
      [taskId, before, pageSize + 1],
    );
  }, { readOnly: true });
  const items = rows.slice(0, pageSize).map(row => ({
    id: row.id, actorName: row.display_name, createdAt: row.created_at, changes: row.changes,
  }));
  res.json({ items, nextBefore: rows.length > pageSize ? items.at(-1).id : null });
});
