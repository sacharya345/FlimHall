import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const MIGRATION_LOCK_ID = 647821093;

export async function runSqlFile(client, filePath) {
  const sql = await readFile(filePath, 'utf8');
  await client.query(sql);
}

export async function applyMigrations(pool, migrationsDirectory, { afterMigration } = {}) {
  const client = await pool.connect();
  let lockAcquired = false;

  try {
    await client.query('SELECT pg_advisory_lock($1::bigint)', [MIGRATION_LOCK_ID]);
    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const filenames = (await readdir(migrationsDirectory))
      .filter((filename) => filename.endsWith('.sql'))
      .sort();
    for (const filename of filenames) {
      if (!/^\d{3,}_[a-z0-9_-]+\.sql$/i.test(filename)) {
        throw new Error(`Invalid migration filename: ${filename}`);
      }
    }

    const { rows } = await client.query('SELECT filename FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.filename));
    const available = new Set(filenames);
    const missing = [...applied].filter((filename) => !available.has(filename));
    if (missing.length > 0) {
      throw new Error(`Applied migration files are missing: ${missing.join(', ')}`);
    }

    const newlyApplied = [];
    for (const filename of filenames) {
      if (!applied.has(filename)) {
        const filePath = path.join(migrationsDirectory, filename);
        await client.query('BEGIN');
        try {
          await runSqlFile(client, filePath);
          await client.query(
            'INSERT INTO schema_migrations (filename) VALUES ($1)',
            [filename]
          );
          await client.query('COMMIT');
        } catch (error) {
          try {
            await client.query('ROLLBACK');
          } catch (rollbackError) {
            throw new AggregateError(
              [error, rollbackError],
              `Migration ${filename} failed and its transaction could not be rolled back.`
            );
          }
          throw error;
        }
        applied.add(filename);
        newlyApplied.push(filename);
      }

      if (afterMigration) {
        await afterMigration(client, filename);
      }
    }

    return newlyApplied;
  } finally {
    try {
      if (lockAcquired) {
        await client.query('SELECT pg_advisory_unlock($1::bigint)', [MIGRATION_LOCK_ID]);
      }
    } finally {
      client.release();
    }
  }
}
