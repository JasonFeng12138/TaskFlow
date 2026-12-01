import { randomUUID } from 'node:crypto';
import { access, mkdir, rm, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { taskAccess } from './access.js';
import { transaction } from './db.js';
import { HttpError, idSchema, notFound, parse } from './http.js';

const text = ['text', 'text/plain'];
const previewFormats = {
  '.jpg': ['image', 'image/jpeg'], '.jpeg': ['image', 'image/jpeg'],
  '.png': ['image', 'image/png'], '.gif': ['image', 'image/gif'],
  '.webp': ['image', 'image/webp'], '.avif': ['image', 'image/avif'],
  '.bmp': ['image', 'image/bmp'], '.ico': ['image', 'image/x-icon'],
  '.pdf': ['pdf', 'application/pdf'],
  '.txt': text, '.md': text, '.markdown': text, '.log': text,
  '.csv': text, '.tsv': text, '.json': text, '.xml': text, '.yaml': text, '.yml': text, '.ini': text,
  '.mp3': ['audio', 'audio/mpeg'], '.wav': ['audio', 'audio/wav'],
  '.m4a': ['audio', 'audio/mp4'], '.aac': ['audio', 'audio/aac'],
  '.ogg': ['audio', 'audio/ogg'], '.oga': ['audio', 'audio/ogg'],
  '.opus': ['audio', 'audio/ogg'], '.flac': ['audio', 'audio/flac'],
  '.mp4': ['video', 'video/mp4'], '.m4v': ['video', 'video/mp4'],
  '.webm': ['video', 'video/webm'], '.mov': ['video', 'video/quicktime'],
  '.docx': ['docx', 'application/octet-stream'],
  '.xlsx': ['xlsx', 'application/octet-stream'],
  '.pptx': ['pptx', 'application/octet-stream'],
};

const MiB = 1024 * 1024;
const previewLimits = { text: MiB, docx: 8 * MiB, xlsx: 8 * MiB, pptx: 8 * MiB, image: 32 * MiB, pdf: 32 * MiB };

function previewFormat(row) {
  const format = previewFormats[path.extname(row.original_name).toLowerCase()];
  return format && row.byte_size <= (previewLimits[format[0]] ?? Infinity) ? format : null;
}

function attachmentView(row) {
  return { id: row.id, name: row.original_name, size: row.byte_size, createdAt: row.created_at, previewKind: previewFormat(row)?.[0] ?? null };
}

export async function attachmentRoutes(directory, maxBytes) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await access(directory, constants.W_OK);
  const router = Router({ mergeParams: true });
  const upload = multer({
    storage: multer.diskStorage({
      destination: directory,
      filename: (_req, _file, done) => done(null, randomUUID()),
    }),
    defParamCharset: 'utf8',
    limits: { fileSize: maxBytes + 1, files: 1, fields: 0, parts: 2 },
  });

  async function accessTask(req, { writable = false, db, lock = false }) {
    const projectId = parse(idSchema, req.params.projectId);
    const taskId = parse(idSchema, req.params.taskId);
    const task = await taskAccess(db, projectId, taskId, req.user.id, { lock });
    if (writable && task.archived_at) throw new HttpError(409, 'TASK_ARCHIVED', 'Restore the task before uploading files.');
    return taskId;
  }

  router.get('/', async (req, res) => {
    const files = await transaction(async db => {
      const taskId = await accessTask(req, { db });
      const { rows } = await db.query('SELECT * FROM attachments WHERE task_id = $1 ORDER BY created_at, id', [taskId]);
      return rows.map(attachmentView);
    }, { readOnly: true });
    res.json(files);
  });

  router.post('/', async (req, _res, next) => {
    await transaction(db => accessTask(req, { db, writable: true }), { readOnly: true });
    next();
  }, upload.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'FILE_REQUIRED', 'Choose a file to upload.');
    let file;
    try {
      const originalName = path.basename(req.file.originalname.replace(/\\/g, '/'))
        .replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 255) || 'attachment';
      file = await transaction(async db => {
        const taskId = await accessTask(req, { db, lock: true, writable: true });
        const { rows: [row] } = await db.query(
          'INSERT INTO attachments (task_id, uploaded_by, storage_key, original_name, byte_size) VALUES ($1,$2,$3,$4,$5) RETURNING *',
          [taskId, req.user.id, req.file.filename, originalName, req.file.size],
        );
        return attachmentView(row);
      });
    } catch (error) {
      await rm(req.file.path, { force: true }).catch(cleanupError => console.error('Attachment cleanup:', cleanupError.message));
      throw error;
    }
    res.status(201).json(file);
  });

  async function readAttachment(req) {
    const id = parse(idSchema, req.params.attachmentId);
    return transaction(async db => {
      const taskId = await accessTask(req, { db });
      const { rows: [row] } = await db.query('SELECT * FROM attachments WHERE id = $1 AND task_id = $2', [id, taskId]);
      if (!row) throw notFound();
      return row;
    }, { readOnly: true });
  }

  async function storedFilePath(file) {
    const location = path.join(directory, file.storage_key);
    try {
      if (!(await stat(location)).isFile()) throw notFound();
    } catch (error) {
      if (error.code === 'ENOENT') throw new HttpError(404, 'FILE_MISSING', 'The stored file is unavailable.');
      throw error;
    }
    return location;
  }

  router.get('/:attachmentId/preview', async (req, res, next) => {
    const file = await readAttachment(req);
    const format = previewFormat(file);
    if (!format) throw new HttpError(415, 'PREVIEW_UNAVAILABLE', 'This attachment cannot be previewed.');
    const location = await storedFilePath(file);
    res.set({
      'Content-Type': format[1],
      'Content-Disposition': 'inline',
      'Content-Security-Policy': "sandbox; default-src 'none'",
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    res.sendFile(location, { cacheControl: false, lastModified: false }, error => {
      if (error?.status === 416 && !res.headersSent) {
        res.set(error.headers).type('json').removeHeader('Content-Disposition');
        return next(new HttpError(416, 'INVALID_RANGE', 'The requested range is outside the file.'));
      }
      if (error) next(error);
    });
  });

  router.get('/:attachmentId/download', async (req, res, next) => {
    const file = await readAttachment(req);
    const location = await storedFilePath(file);
    res.download(location, file.original_name, {
      headers: { 'Content-Type': 'application/octet-stream' },
      cacheControl: false,
      lastModified: false,
    }, error => {
      if (error) next(error);
    });
  });
  return router;
}
