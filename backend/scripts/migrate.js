import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db/pool.js';

const directory = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'db', 'migrations');

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    nombre TEXT PRIMARY KEY,
    sha256 TEXT NOT NULL,
    aplicado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  const files = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  for (const name of files) {
    const sql = await readFile(join(directory, name), 'utf8');
    const hash = createHash('sha256').update(sql).digest('hex');
    const previous = await pool.query('SELECT sha256 FROM schema_migrations WHERE nombre=$1', [name]);
    if (previous.rows[0]) {
      if (previous.rows[0].sha256 !== hash) throw new Error(`La migración aplicada ${name} fue modificada.`);
      continue;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (nombre,sha256) VALUES ($1,$2)', [name, hash]);
      await client.query('COMMIT');
      console.log(`Aplicada: ${name}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
} finally {
  await pool.end();
}
