import { pool, transaction } from './db.js';

const eligible = `FROM tasks t
  JOIN task_assignees a ON a.task_id = t.id
  CROSS JOIN LATERAL (
    SELECT CASE WHEN t.due_date < $1::date THEN 'OVERDUE' ELSE 'DUE_SOON' END AS kind
  ) deadline
  WHERE t.archived_at IS NULL AND t.status <> 'COMPLETED'
    AND (t.due_date < $1::date OR t.due_date = $1::date + 1)
    AND NOT EXISTS (
      SELECT 1 FROM notifications n WHERE n.task_id = t.id AND n.recipient_id = a.user_id
        AND n.reminder_due_date = t.due_date AND n.kind = deadline.kind
    )`;

export async function sendDeadlineReminders(today) {
  const { rows: projects } = await pool.query(`SELECT DISTINCT t.project_id ${eligible}`, [today]);
  for (const { project_id: projectId } of projects) {
    await transaction(async client => {
      // Re-evaluate the schedule and current assignees after concurrent project writes.
      const locked = await client.query('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
      if (!locked.rowCount) return;
      await client.query(
        `INSERT INTO notifications (task_id, recipient_id, kind, reminder_due_date)
         SELECT t.id, a.user_id, deadline.kind, t.due_date ${eligible} AND t.project_id = $2
         ON CONFLICT (task_id, recipient_id, reminder_due_date, kind) WHERE reminder_due_date IS NOT NULL DO NOTHING`,
        [today, projectId],
      );
    });
  }
}

export function startDeadlineReminders(formatDay) {
  let stopped = false;
  let timer;
  let pending;

  function tick() {
    pending = sendDeadlineReminders(formatDay.format(new Date()))
      .catch(error => console.error('Deadline reminder scan failed:', error.code || error.name, error.message))
      .finally(() => {
        if (!stopped) timer = setTimeout(tick, 60_000);
      });
  }
  tick();

  return async () => {
    stopped = true;
    clearTimeout(timer);
    await pending;
  };
}
