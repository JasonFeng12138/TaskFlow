import { Router } from 'express';
import { z } from 'zod';
import { taskAccess, taskVisibility } from './access.js';
import { transaction } from './db.js';
import { HttpError, idSchema, parse } from './http.js';
import { notifyTaskMembers } from './notifications.js';

export const comments = Router({ mergeParams: true });
const pageSize = 30;
const commentInput = z.strictObject({
  body: z.string().trim().min(1).max(4000),
  mentionedUserIds: z.array(idSchema).max(50).optional(),
});

function view(row) {
  return {
    id: row.id, authorId: row.author_id, authorName: row.display_name, body: row.body,
    createdAt: row.created_at, mentions: row.mentions,
  };
}

async function accessTask(client, req, write = false) {
  const projectId = parse(idSchema, req.params.projectId);
  const taskId = parse(idSchema, req.params.taskId);
  const task = await taskAccess(client, projectId, taskId, req.user.id, { lock: write });
  if (write && task.archived_at) throw new HttpError(409, 'TASK_ARCHIVED', 'Restore the task before commenting.');
  return taskId;
}

comments.get('/', async (req, res) => {
  const before = parse(idSchema.optional(), req.query.before) ?? null;
  const page = await transaction(async client => {
    const taskId = await accessTask(client, req);
    const { rows } = await client.query(
      `SELECT c.*, u.display_name, coalesce((
         SELECT jsonb_agg(jsonb_build_object('id', mentioned.id, 'name', mentioned.display_name) ORDER BY mentioned.display_name, mentioned.id)
         FROM task_comment_mentions m JOIN users mentioned ON mentioned.id = m.user_id WHERE m.comment_id = c.id
       ), '[]'::jsonb) AS mentions
       FROM task_comments c LEFT JOIN users u ON u.id = c.author_id
       WHERE c.task_id = $1 AND ($2::uuid IS NULL OR (c.created_at, c.id) <
         (SELECT created_at, id FROM task_comments WHERE id = $2 AND task_id = $1))
       ORDER BY c.created_at DESC, c.id DESC LIMIT $3`,
      [taskId, before, pageSize + 1],
    );
    const items = rows.slice(0, pageSize).reverse();
    return { items: items.map(view), nextBefore: rows.length > pageSize ? items[0].id : null };
  }, { readOnly: true });
  res.json(page);
});

comments.post('/', async (req, res) => {
  const { body, mentionedUserIds = [] } = parse(commentInput, req.body);
  const comment = await transaction(async client => {
    const taskId = await accessTask(client, req, true);
    const mentions = [];
    const ids = [...new Set(mentionedUserIds.map(id => id.toLowerCase()))];
    if (ids.length) {
      const { rows } = await client.query(
        `SELECT u.id, u.display_name AS name FROM tasks t
         JOIN project_members m ON m.project_id = t.project_id JOIN users u ON u.id = m.user_id
         WHERE t.id = $1 AND m.user_id = ANY($2::uuid[]) AND m.user_id <> $3
           AND ${taskVisibility('t', 'm.user_id', 'm.role')}
         ORDER BY u.display_name, u.id`,
        [taskId, ids, req.user.id],
      );
      if (rows.length !== ids.length) {
        throw new HttpError(400, 'INVALID_MENTION', 'Mention other project members who can access this task.');
      }
      mentions.push(...rows);
    }
    const { rows: [row] } = await client.query(
      'INSERT INTO task_comments (task_id, author_id, body) VALUES ($1, $2, $3) RETURNING *',
      [taskId, req.user.id, body],
    );
    if (mentions.length) {
      await client.query(
        'INSERT INTO task_comment_mentions (comment_id, user_id) SELECT $1, id FROM unnest($2::uuid[]) AS members(id)',
        [row.id, ids],
      );
      await notifyTaskMembers(client, taskId, req.user.id, 'MENTION', ids);
    }
    return view({ ...row, display_name: req.user.display_name, mentions });
  });
  res.status(201).json(comment);
});
