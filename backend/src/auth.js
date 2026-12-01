import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { rateLimit } from 'express-rate-limit';
import { Router } from 'express';
import { z } from 'zod';
import { pool, transaction } from './db.js';
import { emailSchema, HttpError, parse } from './http.js';

const derive = promisify(scrypt);
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const sessionDays = 7;
const cookieName = 'taskflow_session';
const cookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.COOKIE_SECURE === 'true',
  path: '/api',
};

const loginSchema = z.strictObject({ email: emailSchema, password: z.string().min(1).max(128) });
const registrationSchema = loginSchema.extend({
  name: z.string().trim().min(1).max(80),
  password: z.string().min(12).max(128),
});
const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMIT', message: 'Too many authentication attempts. Try again later.' } },
});

export function publicUser(row) {
  const colors = ['bg-blue-200 text-blue-700', 'bg-emerald-200 text-emerald-700', 'bg-purple-200 text-purple-700', 'bg-amber-200 text-amber-700'];
  return {
    id: row.id,
    email: row.email,
    name: row.display_name,
    initials: row.display_name.split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase(),
    color: colors[parseInt(row.id.slice(-1), 16) % colors.length],
  };
}

async function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 64, scryptOptions);
  return salt + ':' + hash.toString('hex');
}

async function verifyPassword(password, stored) {
  const [salt, hex] = (stored || '00000000000000000000000000000000:' + '0'.repeat(128)).split(':');
  const actual = await derive(password, salt, 64, scryptOptions);
  return timingSafeEqual(actual, Buffer.from(hex, 'hex')) && Boolean(stored);
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

function requestToken(req) {
  return req.get('Cookie')?.match(/(?:^|;\s*)taskflow_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

async function newSession(client, userId) {
  const token = randomBytes(32).toString('hex');
  await client.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '7 days')", [tokenHash(token), userId]);
  return token;
}

function sendSession(res, user, token, status = 200) {
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionDays * 86400000 }).status(status).json(publicUser(user));
}

export async function requireUser(req, _res, next) {
  const token = requestToken(req);
  if (token) {
    const { rows } = await pool.query(
      'SELECT u.id, u.email, u.display_name FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = $1 AND s.expires_at > now()',
      [tokenHash(token)],
    );
    if (rows[0]) {
      req.user = rows[0];
      return next();
    }
  }
  throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
}

export const auth = Router();

auth.get('/config', (_req, res) => res.json({ allowSignup: process.env.ALLOW_SIGNUP === 'true' }));

export async function createAccount(client, input) {
  const { email, name, password } = parse(registrationSchema, input);
  const hash = await passwordHash(password);
  const { rows: [user] } = await client.query(
    'INSERT INTO users (email, display_name, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id, email, display_name',
    [email, name, hash],
  );
  if (!user) throw new HttpError(409, 'EMAIL_EXISTS', 'An account with that email already exists.');
  return user;
}

auth.post('/register', authLimit, async (req, res) => {
  if (process.env.ALLOW_SIGNUP !== 'true') throw new HttpError(403, 'SIGNUP_DISABLED', 'Account registration is disabled.');
  const result = await transaction(async client => {
    const user = await createAccount(client, req.body);
    return { user, token: await newSession(client, user.id) };
  });
  sendSession(res, result.user, result.token, 201);
});

auth.post('/login', authLimit, async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const { rows: [user] } = await pool.query('SELECT id, email, display_name, password_hash FROM users WHERE email = $1', [email]);
  if (!await verifyPassword(password, user?.password_hash)) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  const token = await transaction(async client => {
    await client.query('DELETE FROM sessions WHERE expires_at <= now()');
    return newSession(client, user.id);
  });
  sendSession(res, user, token);
});

auth.post('/logout', async (req, res) => {
  const token = requestToken(req);
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
  res.clearCookie(cookieName, cookieOptions).status(204).end();
});
