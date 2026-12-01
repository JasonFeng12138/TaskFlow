import { Router } from 'express';
import { z } from 'zod';
import { projectAccess, taskVisibility } from './access.js';
import { publicUser } from './auth.js';
import { transaction } from './db.js';
import { emailSchema, HttpError, idSchema, notFound, parse } from './http.js';
import { unreadNotificationCount } from './notifications.js';
import { recordMemberRemoval } from './task-activity.js';
import { taskProjection, taskView } from './tasks.js';
import { weeklyReport } from './weekly-reports.js';

const projectBody = z.strictObject({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(2000),
});
const projectCreate = projectBody.partial({ description: true });
const projectPatch = projectBody.partial().refine(value => Object.keys(value).length > 0, 'Provide a project name or description.');
const memberBody = z.strictObject({ email: emailSchema });
const memberRole = z.strictObject({ role: z.enum(['MANAGER', 'MEMBER']) });

export async function workspace(req, res) {
  const result = await transaction(async client => {
    const { rows: projects } = await client.query(
      'SELECT p.id, p.name, p.description, m.role FROM projects p JOIN project_members m ON m.project_id = p.id WHERE m.user_id = $1 ORDER BY p.created_at, p.id',
      [req.user.id],
    );
    const { rows: members } = await client.query(
      'SELECT member.project_id, u.id, u.email, u.display_name, member.role FROM project_members own JOIN project_members member ON member.project_id = own.project_id JOIN users u ON u.id = member.user_id WHERE own.user_id = $1 ORDER BY member.added_at, u.id',
      [req.user.id],
    );
    const { rows: tasks } = await client.query(
      `SELECT ${taskProjection}, (row_number() OVER (
         PARTITION BY t.project_id, t.status, (t.archived_at IS NULL) ORDER BY t.position, t.id
       ) - 1)::int AS visible_position
       FROM tasks t JOIN project_members m ON m.project_id = t.project_id
       WHERE m.user_id = $1 AND ${taskVisibility('t', '$1', 'm.role')}
       ORDER BY t.project_id, t.status, t.position, t.id`,
      [req.user.id],
    );
    const currentUser = publicUser(req.user);
    const users = { [currentUser.id]: currentUser };
    const membersByProject = {};
    for (const row of members) {
      const user = publicUser(row);
      users[user.id] = user;
      (membersByProject[row.project_id] ??= []).push({ ...user, role: row.role });
    }
    const unreadNotifications = await unreadNotificationCount(client, currentUser.id);
    return { currentUser, users, projects, membersByProject, tasks: tasks.map(taskView), unreadNotifications };
  }, { readOnly: true });
  res.json(result);
}

export const projects = Router();
projects.get('/:projectId/reports/weekly', weeklyReport);

projects.post('/', async (req, res) => {
  const { name, description = '' } = parse(projectCreate, req.body);
  const result = await transaction(async client => {
    const { rows: [project] } = await client.query(
      'INSERT INTO projects (name, description) VALUES ($1, $2) RETURNING id, name, description', [name, description],
    );
    await client.query("INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'OWNER')", [project.id, req.user.id]);
    return { ...project, role: 'OWNER' };
  });
  res.status(201).json(result);
});

projects.patch('/:projectId', async (req, res) => {
  const id = parse(idSchema, req.params.projectId);
  const { name, description } = parse(projectPatch, req.body);
  const result = await transaction(async client => {
    await projectAccess(client, id, req.user.id, { lock: true, owner: true });
    const { rows: [project] } = await client.query(
      'UPDATE projects SET name = coalesce($2, name), description = coalesce($3, description) WHERE id = $1 RETURNING id, name, description',
      [id, name ?? null, description ?? null],
    );
    return { ...project, role: 'OWNER' };
  });
  res.json(result);
});

projects.post('/:projectId/members', async (req, res) => {
  const id = parse(idSchema, req.params.projectId);
  const { email } = parse(memberBody, req.body);
  const result = await transaction(async client => {
    await projectAccess(client, id, req.user.id, { lock: true, owner: true });
    const { rows: [user] } = await client.query('SELECT id, email, display_name FROM users WHERE email = $1', [email]);
    if (!user) throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Ask this person to register before adding them.');
    const saved = await client.query(
      "INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'MEMBER') ON CONFLICT DO NOTHING", [id, user.id],
    );
    if (!saved.rowCount) throw new HttpError(409, 'ALREADY_MEMBER', 'This account already belongs to the project.');
    return { ...publicUser(user), role: 'MEMBER' };
  });
  res.status(201).json(result);
});

projects.patch('/:projectId/members/:userId', async (req, res) => {
  const id = parse(idSchema, req.params.projectId);
  const userId = parse(idSchema, req.params.userId);
  const { role } = parse(memberRole, req.body);
  const member = await transaction(async client => {
    const actorRole = await projectAccess(client, id, req.user.id, { lock: true });
    if (actorRole === 'MEMBER') throw new HttpError(403, 'MANAGER_REQUIRED', 'Only project owners and managers can assign roles.');
    const { rows: [target] } = await client.query(
      'SELECT m.role, u.id, u.email, u.display_name FROM project_members m JOIN users u ON u.id = m.user_id WHERE m.project_id = $1 AND m.user_id = $2',
      [id, userId],
    );
    if (!target) throw notFound();
    if (target.role === 'OWNER') throw new HttpError(400, 'OWNER_ROLE_IMMUTABLE', 'The project owner role cannot be changed.');
    if (req.user.id === userId) throw new HttpError(403, 'ROLE_SELF_CHANGE', 'You cannot change your own project role.');
    await client.query('UPDATE project_members SET role = $3 WHERE project_id = $1 AND user_id = $2', [id, userId, role]);
    return { ...publicUser(target), role };
  });
  res.json(member);
});

projects.delete('/:projectId/members/:userId', async (req, res) => {
  const id = parse(idSchema, req.params.projectId);
  const userId = parse(idSchema, req.params.userId);
  await transaction(async client => {
    await projectAccess(client, id, req.user.id, { lock: true, owner: true });
    if (req.user.id === userId) throw new HttpError(400, 'OWNER_IMMUTABLE', 'The project owner cannot be removed.');
    await recordMemberRemoval(client, id, userId, req.user.id);
    await client.query(
      'UPDATE tasks SET version = version + 1, updated_at = now() WHERE id IN (SELECT task_id FROM task_assignees WHERE project_id = $1 AND user_id = $2)',
      [id, userId],
    );
    const result = await client.query('DELETE FROM project_members WHERE project_id = $1 AND user_id = $2', [id, userId]);
    if (!result.rowCount) throw notFound();
  });
  res.status(204).end();
});
