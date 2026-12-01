import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function parse(schema, value) {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const [issue] = parsed.error.issues;
  const location = issue.path.join('.');
  throw new HttpError(400, 'INVALID_INPUT', location ? location + ': ' + issue.message : issue.message);
}

export const idSchema = z.uuid();
export const emailSchema = z.email().max(254).transform(value => value.toLowerCase());
export const notFound = () => new HttpError(404, 'NOT_FOUND', 'The requested resource was not found.');

export function sameOrigin(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('Origin');
  if (req.get('Sec-Fetch-Site') === 'cross-site') {
    throw new HttpError(403, 'ORIGIN_DENIED', 'Cross-site writes are disabled.');
  }
  if (origin) {
    const expected = process.env.APP_ORIGIN || req.protocol + '://' + req.get('host');
    if (origin !== expected) throw new HttpError(403, 'ORIGIN_DENIED', 'Request origin is not permitted.');
  }
  next();
}
