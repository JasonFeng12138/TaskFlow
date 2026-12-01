import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

export const pool = new pg.Pool({
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
  max: 10,
});
pool.on('error', error => console.error('Idle PostgreSQL connection:', error.message));

export async function transaction(work, { readOnly = false } = {}) {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

export async function migrate() {
  const directory = new URL('../migrations/', import.meta.url);
  const migrations = (await readdir(directory)).filter(name => /^\d+_.+\.sql$/.test(name)).sort();
  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(78110420261129)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const { rows } = await client.query('SELECT version FROM schema_migrations');
    const applied = new Set(rows.map(row => row.version));
    for (const migration of migrations) {
      if (applied.has(migration)) continue;
      await client.query(await readFile(new URL(migration, directory), 'utf8'));
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [migration]);
      console.log('Applied migration:', migration);
    }
  });
}
