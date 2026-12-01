import { z } from 'zod';
import { projectAccess } from './access.js';
import { calendarDate, calendarTimeZone } from './calendar.js';
import { transaction } from './db.js';
import { idSchema, parse } from './http.js';

const reportQuery = z.strictObject({
  start: calendarDate,
  end: calendarDate,
  lang: z.enum(['zh-CN', 'zh-TW', 'en']).default('zh-CN'),
}).refine(({ start, end }) => start <= end, 'The start date must be on or before the end date.');

const labels = {
  'zh-CN': {
    headers: ['项目', '周报分类', '任务标题', '负责人', '当前状态', '优先级', '计划开始日', '截止日期', '完成日期'],
    statuses: { TODO: '未开始', IN_PROGRESS: '进行中', COMPLETED: '已完成', OVERDUE: '已逾期' },
    priorities: { HIGH: '高', MEDIUM: '中', LOW: '低' },
  },
  'zh-TW': {
    headers: ['專案', '週報分類', '任務標題', '負責人', '目前狀態', '優先級', '計畫開始日', '截止日期', '完成日期'],
    statuses: { TODO: '未開始', IN_PROGRESS: '進行中', COMPLETED: '已完成', OVERDUE: '已逾期' },
    priorities: { HIGH: '高', MEDIUM: '中', LOW: '低' },
  },
  en: {
    headers: ['Project', 'Report category', 'Task title', 'Assignees', 'Current status', 'Priority', 'Planned start', 'Due date', 'Completion date'],
    statuses: { TODO: 'Pending', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', OVERDUE: 'Overdue' },
    priorities: { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' },
  },
};

function csvCell(value = '') {
  const text = value ?? '';
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export async function weeklyReport(req, res) {
  const projectId = parse(idSchema, req.params.projectId);
  const { start, end, lang } = parse(reportQuery, req.query);
  const { project, rows } = await transaction(async client => {
    await projectAccess(client, projectId, req.user.id, { owner: true });
    const { rows: [project] } = await client.query('SELECT name FROM projects WHERE id = $1', [projectId]);
    const { rows } = await client.query(
      `WITH bounds AS (
         SELECT $3::date AS end_day, (now() AT TIME ZONE $4::text)::date AS today,
           $2::date::timestamp AT TIME ZONE $4 AS start_at,
           ($3::date + 1)::timestamp AT TIME ZONE $4 AS end_at
       ), classified AS (
         SELECT t.id, t.title, t.status, t.priority, t.planned_start_date, t.due_date, t.completed_at,
           CASE
             WHEN t.status = 'COMPLETED' AND t.completed_at >= b.start_at AND t.completed_at < b.end_at THEN 'COMPLETED'
             WHEN t.status <> 'COMPLETED' AND t.due_date < b.today AND t.due_date <= b.end_day THEN 'OVERDUE'
             WHEN t.status = 'IN_PROGRESS' AND coalesce(t.started_at, t.created_at) < b.end_at THEN 'IN_PROGRESS'
           END AS category
         FROM tasks t CROSS JOIN bounds b
         WHERE t.project_id = $1 AND t.archived_at IS NULL AND t.created_at < b.end_at
       )
       SELECT c.title, c.status, c.priority, c.category,
         to_char(c.planned_start_date, 'YYYY-MM-DD') AS start_day,
         to_char(c.due_date, 'YYYY-MM-DD') AS due_day,
         to_char(c.completed_at AT TIME ZONE $4, 'YYYY-MM-DD') AS completed_day,
         (SELECT string_agg(u.display_name, ', ' ORDER BY u.display_name, u.id)
          FROM task_assignees a JOIN users u ON u.id = a.user_id
          WHERE a.project_id = $1 AND a.task_id = c.id) AS assignees
       FROM classified c WHERE c.category IS NOT NULL
       ORDER BY c.category, c.due_date NULLS LAST, c.title, c.id`,
      [projectId, start, end, calendarTimeZone],
    );
    return { project, rows };
  }, { readOnly: true });

  const { headers, statuses, priorities } = labels[lang];
  const lines = [headers, ...rows.map(row => [
    project.name, statuses[row.category], row.title, row.assignees, statuses[row.status], priorities[row.priority],
    row.start_day, row.due_day, row.completed_day,
  ])];
  res.attachment('taskflow-weekly-' + start + '_' + end + '.csv');
  res.type('text/csv').send('\uFEFF' + lines.map(line => line.map(csvCell).join(',')).join('\r\n') + '\r\n');
}
