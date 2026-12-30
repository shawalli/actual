// @ts-strict-ignore
import * as nativeFs from 'fs';
import * as path from 'path';

import * as sqlite from '#platform/server/sqlite';
import * as db from '#server/db';

import { ensureForkSchema, LEGACY_FORK_FLAG_MIGRATION } from './fork-schema';
import {
  getAppliedMigrations,
  getMigrationList,
  getPending,
  migrate,
  withMigrationsDir,
} from './migrations';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../../migrations');

function migrationId(name: string): number {
  return parseInt(name, 10);
}

type ColumnInfo = {
  name: string;
  type: string;
  notnull: number;
  dflt_value: string | null;
};

function flagColumn(): ColumnInfo | undefined {
  return db
    .runQuery<ColumnInfo>('PRAGMA table_info(transactions)', [], true)
    .find(column => column.name === 'flag');
}

async function migrateWithRealMigrations(): Promise<void> {
  await withMigrationsDir(MIGRATIONS_DIR, async () => {
    await migrate(db.getDatabase());
  });
}

// `migrate` is wrapped by mocks/setup.ts and returns nothing, so read
// what is still pending from the database instead
async function pendingMigrations(): Promise<string[]> {
  return getPending(
    await getAppliedMigrations(db.getDatabase()),
    await getMigrationList(MIGRATIONS_DIR),
  );
}

beforeEach(global.emptyDatabase(true));

describe('fork schema (#25)', () => {
  test('a new budget gets a nullable flag column', async () => {
    await migrateWithRealMigrations();

    expect(flagColumn()).toEqual(
      expect.objectContaining({ type: 'TEXT', notnull: 0, dflt_value: null }),
    );
  });

  test('migrating twice is a no-op', async () => {
    await migrateWithRealMigrations();

    await migrateWithRealMigrations();
    expect(await pendingMigrations()).toEqual([]);
    expect(flagColumn()).toBeDefined();
  });

  test('upgrades a budget from an older fork release', async () => {
    // State left by fork releases up to v26.8.1.1: every stock
    // migration, the flag column, and the legacy migration row
    await migrateWithRealMigrations();
    db.runQuery('INSERT INTO __migrations__ (id) VALUES (?)', [
      LEGACY_FORK_FLAG_MIGRATION,
    ]);
    db.runQuery("INSERT INTO transactions (id, flag) VALUES ('t1', 'red')");

    await migrateWithRealMigrations();
    expect(await pendingMigrations()).toEqual([]);

    expect(await getAppliedMigrations(db.getDatabase())).not.toContain(
      LEGACY_FORK_FLAG_MIGRATION,
    );
    expect(
      await db.first<{ flag: string }>(
        "SELECT flag FROM transactions WHERE id = 't1'",
      ),
    ).toEqual({ flag: 'red' });
  });

  test('adds the column to a budget created by stock Actual', async () => {
    await migrateWithRealMigrations();
    db.execQuery('ALTER TABLE transactions DROP COLUMN flag');
    expect(flagColumn()).toBeUndefined();

    await migrateWithRealMigrations();
    expect(await pendingMigrations()).toEqual([]);
    expect(flagColumn()).toBeDefined();
  });

  test('records only migrations that ship as files (stock-compatible)', async () => {
    await migrateWithRealMigrations();

    const available = await getMigrationList(MIGRATIONS_DIR);
    expect(await getAppliedMigrations(db.getDatabase())).toEqual(
      available.map(migrationId),
    );
    expect(await pendingMigrations()).toEqual([]);
  });

  test('ignores a database without a transactions table', async () => {
    await sqlite.init();
    const bareDb = await sqlite.openDatabase(':memory:');

    expect(() => ensureForkSchema(bareDb)).not.toThrow();
    expect(
      sqlite.runQuery(
        bareDb,
        "SELECT name FROM sqlite_master WHERE name = 'transactions'",
        [],
        true,
      ),
    ).toEqual([]);
    sqlite.closeDatabase(bareDb);
  });

  // Merge guards: these fail during an upstream sync if the fork's
  // schema setup would stop being stock-compatible
  test('the legacy flag migration file is not shipped', async () => {
    const ids = (await getMigrationList(MIGRATIONS_DIR)).map(migrationId);
    expect(ids).not.toContain(LEGACY_FORK_FLAG_MIGRATION);
  });

  test('no shipped migration adds transactions.flag', async () => {
    // If upstream ever adds its own `flag` column, its ADD COLUMN would
    // fail on fork budgets: `ensureForkSchema` must then defer to it
    const offenders = nativeFs
      .readdirSync(MIGRATIONS_DIR)
      .filter(name =>
        /ALTER\s+TABLE\s+transactions\s+ADD\s+COLUMN\s+flag\b/i.test(
          nativeFs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8'),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
