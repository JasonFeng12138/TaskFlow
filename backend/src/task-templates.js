import { Router } from 'express';
import { z } from 'zod';
import { pool } from './db.js';
import { HttpError, idSchema, notFound, parse } from './http.js';
import { taskContent, taskTitle } from './task-content.js';

const templateInput = taskContent.extend({ checklist: z.array(taskTitle).max(100) });
const fields = 'id, title, description, priority, tags, checklist';

export const taskTemplates = Router();

taskTemplates.get('/', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT ${fields} FROM task_templates WHERE owner_id = $1 ORDER BY lower(title), id`,
    [req.user.id],
  );
  res.json(rows);
});

taskTemplates.post('/', async (req, res) => {
  const { title, description, priority, tags, checklist } = parse(templateInput, req.body);
  const { rows: [template] } = await pool.query(
    `INSERT INTO task_templates (owner_id, title, description, priority, tags, checklist)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (owner_id, lower(title)) DO NOTHING RETURNING ${fields}`,
    [req.user.id, title, description, priority, [...new Set(tags)], checklist],
  );
  if (!template) throw new HttpError(409, 'TEMPLATE_EXISTS', 'A template with this title already exists.');
  res.status(201).json(template);
});

taskTemplates.delete('/:id', async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const result = await pool.query('DELETE FROM task_templates WHERE id = $1 AND owner_id = $2', [id, req.user.id]);
  if (!result.rowCount) throw notFound();
  res.status(204).end();
});
