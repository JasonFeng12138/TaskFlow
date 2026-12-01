import { HttpError, notFound } from './http.js';

export async function projectAccess(db, projectId, userId, { lock = false, owner = false } = {}) {
  // Take the project lock in a separate statement so membership is read after a concurrent removal.
  if (lock) {
    const project = await db.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
    if (!project.rowCount) throw notFound();
  }
  const { rows: [member] } = await db.query(
    'SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2', [projectId, userId],
  );
  if (!member) throw notFound();
  if (owner && member.role !== 'OWNER') throw new HttpError(403, 'OWNER_REQUIRED', 'Only the project owner can do that.');
  return member.role;
}

// Aliases and parameter expressions come from the calling SQL, never from a request.
export function taskVisibility(alias, viewer, role) {
  return `(${role} = 'OWNER' OR ${alias}.created_by = ${viewer} OR EXISTS (
    SELECT 1 FROM task_assignees a WHERE a.task_id = ${alias}.id AND a.user_id = ${viewer}
  ))`;
}

export async function taskAccess(db, projectId, taskId, userId, { lock = false } = {}) {
  const role = await projectAccess(db, projectId, userId, { lock });
  const { rows: [task] } = await db.query(
    `SELECT t.archived_at FROM tasks t WHERE t.project_id = $1 AND t.id = $2
     AND ${taskVisibility('t', '$3', '$4')}`,
    [projectId, taskId, userId, role],
  );
  if (!task) throw notFound();
  return task;
}
