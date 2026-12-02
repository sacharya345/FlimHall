import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyMigrations } from './migrateDatabase.js';

const migrationsDirectory = fileURLToPath(
  new URL('../../../database/migrations/', import.meta.url)
);

function createFakePool() {
  const applied = new Set();
  const events = [];
  const client = {
    async query(sql, values = []) {
      const statement = sql.trim();
      events.push({ statement, values });
      if (statement === 'SELECT filename FROM schema_migrations') {
        return { rows: [...applied].map((filename) => ({ filename })) };
      }
      if (statement.startsWith('INSERT INTO schema_migrations')) {
        applied.add(values[0]);
      }
      return { rows: [] };
    },
    release() {
      events.push({ statement: 'RELEASE' });
    }
  };
  return {
    pool: { connect: async () => client },
    applied,
    events
  };
}

test('applies each migration once and reruns the demo seed boundary each setup', async () => {
  const migrationFiles = (await readdir(migrationsDirectory))
    .filter((filename) => filename.endsWith('.sql'))
    .sort();
  const { pool, applied, events } = createFakePool();
  const seedRuns = [];
  const afterMigration = async (_client, filename) => {
    if (filename === '004_booking_payment_details.sql') {
      seedRuns.push(filename);
      events.push({ statement: 'RUN DEMO SEED' });
    }
  };

  const newlyApplied = await applyMigrations(pool, migrationsDirectory, { afterMigration });

  assert.deepEqual(newlyApplied, migrationFiles);
  assert.deepEqual([...applied], migrationFiles);
  assert.equal(seedRuns.length, 1);
  const seedIndex = events.findIndex((event) => event.statement === 'RUN DEMO SEED');
  const migration005Index = events.findIndex(
    (event) => event.statement.includes('ALTER TABLE movies ADD COLUMN IF NOT EXISTS backdrop_url')
  );
  assert.ok(seedIndex > -1);
  assert.ok(migration005Index > seedIndex);

  const secondRun = await applyMigrations(pool, migrationsDirectory, { afterMigration });

  assert.deepEqual(secondRun, []);
  assert.equal(seedRuns.length, 2);
  assert.equal(
    events.filter((event) => event.statement.startsWith('INSERT INTO schema_migrations')).length,
    migrationFiles.length
  );
});
