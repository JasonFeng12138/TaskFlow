import { Router } from 'express';
import { z } from 'zod';
import { projectAccess, taskVisibility } from './access.js';
import { transaction } from './db.js';
import { idSchema, notFound, parse } from './http.js';

const pageSize = 30;
const unreadOnlyParam = z.enum(['true', 'false']).optional();
const visibleNotifications = `FROM notifications n
  JOIN tasks t ON t.id = n.task_id
  JOIN project_members m ON m.project_id = t.project_id AND m.user_id = n.recipient_id
  WHERE n.recipient_id = $1 AND ${taskVisibility('t', '$1', 'm.role')}`;

export async function notifyTaskMembers(client, taskId, actorId, kind, userIds) {
  if (!userIds.some(id => id !== actorId)) return;
  await client.query(
    `INSERT INTO notifications (recipient_id, task_id, actor_id, kind)
     SELECT id, $1, $2, $3 FROM unnest($4::uuid[]) AS recipients(id) WHERE id <> $2`,
    [taskId, actorId, kind, userIds],
  );
}

export async function unreadNotificationCount(client, userId) {
  const { rows: [row] } = await client.query(
    `SELECT count(*)::int AS count ${visibleNotifications} AND n.read_at IS NULL`, [userId],
  );
  return row.count;
}

export const notifications = Router();

notifications.get('/', async (req, res) => {
  const before = parse(idSchema.optional(), req.query.before) ?? null;
  const unreadOnly = parse(unreadOnlyParam, req.query.unreadOnly) === 'true';
  const { rows } = await transaction(client => client.query(
    `WITH visible AS NOT MATERIALIZED (
       SELECT n.id, n.kind, n.created_at, n.read_at, n.task_id, n.actor_id, t.project_id, t.title,
         to_char(n.reminder_due_date, 'YYYY-MM-DD') AS reminder_due_day
       ${visibleNotifications}
     )
     SELECT v.*, u.display_name, p.name AS project_name FROM visible v
     LEFT JOIN users u ON u.id = v.actor_id
     JOIN projects p ON p.id = v.project_id
     WHERE (NOT $3::boolean OR v.read_at IS NULL)
       AND ($2::uuid IS NULL OR (v.created_at, v.id) < (SELECT created_at, id FROM visible WHERE id = $2))
     ORDER BY v.created_at DESC, v.id DESC LIMIT $4`,
    [req.user.id, before, unreadOnly, pageSize + 1],
  ), { readOnly: true });
  const items = rows.slice(0, pageSize).map(row => ({
    id: row.id,
    kind: row.kind,
    projectId: row.project_id,
    projectName: row.project_name,
    taskId: row.task_id,
    taskTitle: row.title,
    actorName: row.display_name,
    reminderDueDate: row.reminder_due_day,
    createdAt: row.created_at,
    readAt: row.read_at,
  }));
  res.json({ items, nextBefore: rows.length > pageSize ? items.at(-1).id : null });
});

notifications.post('/read-all', async (req, res) => {
  const userId = req.user.id;
  const unreadAtStart = 'AND n.read_at IS NULL AND n.created_at <= transaction_timestamp()';
  await transaction(async client => {
    // Lock in UUID order, then read permissions again in the update's snapshot.
    const { rows } = await client.query(
      `SELECT id FROM projects WHERE id IN
        (SELECT t.project_id ${visibleNotifications} ${unreadAtStart})
       ORDER BY id FOR UPDATE`,
      [userId],
    );
    if (!rows.length) return;
    await client.query(
      `UPDATE notifications SET read_at = now() WHERE id IN (
         SELECT n.id ${visibleNotifications} ${unreadAtStart} AND t.project_id = ANY($2::uuid[])
       )`,
      [userId, rows.map(row => row.id)],
    );
  });
  res.status(204).end();
});

notifications.post('/:id/read', async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const userId = req.user.id;
  await transaction(async client => {
    const { rows: [notification] } = await client.query(
      `SELECT t.project_id ${visibleNotifications} AND n.id = $2`, [userId, id],
    );
    if (!notification) throw notFound();
    await projectAccess(client, notification.project_id, userId, { lock: true });
    const result = await client.query(
      `UPDATE notifications SET read_at = coalesce(read_at, now())
       WHERE id IN (SELECT n.id ${visibleNotifications} AND n.id = $2)`,
      [userId, id],
    );
    if (!result.rowCount) throw notFound();
  });
  res.status(204).end();
});
