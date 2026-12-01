import { createAccount, publicUser } from './auth.js';
import { pool } from './db.js';

try {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const account = await createAccount(pool, JSON.parse(Buffer.concat(chunks).toString('utf8')));
  const { id, name, email } = publicUser(account);
  console.log(JSON.stringify({ id, name, email }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
