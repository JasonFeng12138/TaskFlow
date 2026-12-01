import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { MulterError } from 'multer';
import { attachmentRoutes } from './attachments.js';
import { auth, requireUser } from './auth.js';
import { calendarTimeZone } from './calendar.js';
import { migrate, pool } from './db.js';
import { startDeadlineReminders } from './deadline-reminders.js';
import { HttpError, notFound, sameOrigin } from './http.js';
import { notifications } from './notifications.js';
import { projects, workspace } from './projects.js';
import { tasks } from './tasks.js';
import { taskTemplates } from './task-templates.js';

process.umask(0o077);

const port = Number(process.env.PORT || 4000);
const host = process.env.HOST || '127.0.0.1';
const maxBytes = Number(process.env.MAX_UPLOAD_BYTES || 20 * 1024 * 1024);
const reminderDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: calendarTimeZone,
  year: 'numeric', month: '2-digit', day: '2-digit',
});
if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > 1024 ** 3) {
  throw new Error('MAX_UPLOAD_BYTES must be an integer between 1 and 1073741824.');
}
const storage = path.resolve(process.env.ATTACHMENT_DIR || fileURLToPath(new URL('../storage/', import.meta.url)));
const frontend = path.resolve(process.env.WEB_DIST || fileURLToPath(new URL('../../TaskFlow-web/dist/', import.meta.url)));
const files = await attachmentRoutes(storage, maxBytes);

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
  next();
});

const api = express.Router();
api.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
api.use(sameOrigin, express.json({ limit: '512kb' }));
api.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});
api.use('/auth', auth);
api.get('/workspace', requireUser, workspace);
api.use('/notifications', requireUser, notifications);
api.use('/task-templates', requireUser, taskTemplates);
api.use('/projects/:projectId/tasks/:taskId/attachments', requireUser, files);
api.use('/projects/:projectId/tasks', requireUser, tasks);
api.use('/projects', requireUser, projects);
api.use((_req, _res) => { throw notFound(); });
app.use('/api', api);

if (existsSync(path.join(frontend, 'index.html'))) {
  app.use('/assets', express.static(path.join(frontend, 'assets'), { immutable: true, maxAge: '365d', fallthrough: false }));
  app.get('/', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(frontend, 'index.html'), { cacheControl: false }));
}
app.use((_req, _res) => { throw notFound(); });
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return res.status(error.status).json({ error: { code: error.code, message: error.message } });
  if (error instanceof MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 400).json({
      error: { code: tooLarge ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD', message: tooLarge ? 'The file exceeds the upload limit.' : 'Upload exactly one file.' },
    });
  }
  if (error.status === 400 || error.status === 413 || error.status === 404) {
    return res.status(error.status).json({ error: { code: 'INVALID_REQUEST', message: 'The request could not be processed.' } });
  }
  console.error('Request failed:', error.code || error.name, error.message);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'The server could not complete the request.' } });
});

await migrate();
const stopDeadlineReminders = startDeadlineReminders(reminderDay);
const server = app.listen(port, host, () => console.log('TaskFlow listening on http://' + host + ':' + port));
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => server.close(async () => {
    await stopDeadlineReminders();
    await pool.end();
    process.exitCode = 0;
  }));
}
