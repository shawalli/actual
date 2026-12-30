// @ts-strict-ignore
import * as nativeFs from 'fs';
import * as os from 'os';
import * as path from 'path';

import * as sqlite from '#platform/server/sqlite';
import * as db from '#server/db';

import { ensureForkSchema, LEGACY_FORK_MIGRATIONS } from './fork-schema';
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

function transactionsColumn(name: string): ColumnInfo | undefined {
  return db
    .runQuery<ColumnInfo>('PRAGMA table_info(transactions)', [], true)
    .find(column => column.name === name);
}

function flagColumn(): ColumnInfo | undefined {
  return transactionsColumn('flag');
}

function giftCardColumn(): ColumnInfo | undefined {
  return transactionsColumn('isGiftCard');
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
  test('a new budget gets the fork columns', async () => {
    await migrateWithRealMigrations();

    expect(flagColumn()).toEqual(
      expect.objectContaining({ type: 'TEXT', notnull: 0, dflt_value: null }),
    );
    expect(giftCardColumn()).toEqual(
      expect.objectContaining({
        type: 'INTEGER',
        notnull: 0,
        dflt_value: '0',
      }),
    );
  });

  test('migrating twice is a no-op', async () => {
    await migrateWithRealMigrations();

    await migrateWithRealMigrations();
    expect(await pendingMigrations()).toEqual([]);
    expect(flagColumn()).toBeDefined();
    expect(giftCardColumn()).toBeDefined();
  });

  test('upgrades a budget from an older fork release', async () => {
    // State left by older fork releases: every stock migration, the fork
    // columns, and a legacy migration row for each of them
    await migrateWithRealMigrations();
    for (const id of LEGACY_FORK_MIGRATIONS) {
      db.runQuery('INSERT INTO __migrations__ (id) VALUES (?)', [id]);
    }
    db.runQuery(
      "INSERT INTO transactions (id, flag, isGiftCard) VALUES ('t1', 'red', 1)",
    );

    await migrateWithRealMigrations();
    expect(await pendingMigrations()).toEqual([]);

    const applied = await getAppliedMigrations(db.getDatabase());
    for (const id of LEGACY_FORK_MIGRATIONS) {
      expect(applied).not.toContain(id);
    }
    expect(
      await db.first<{ flag: string; isGiftCard: number }>(
        "SELECT flag, isGiftCard FROM transactions WHERE id = 't1'",
      ),
    ).toEqual({ flag: 'red', isGiftCard: 1 });
  });

  test('adds the column to a budget created by stock Actual', async () => {
    await migrateWithRealMigrations();
    db.runQuery("INSERT INTO transactions (id) VALUES ('t1')");
    db.execQuery('ALTER TABLE transactions DROP COLUMN flag');
    db.execQuery('ALTER TABLE transactions DROP COLUMN isGiftCard');
    expect(flagColumn()).toBeUndefined();
    expect(giftCardColumn()).toBeUndefined();

    await migrateWithRealMigrations();
    expect(await pendingMigrations()).toEqual([]);
    expect(flagColumn()).toBeDefined();
    expect(giftCardColumn()).toBeDefined();
    expect(
      await db.first<{ isGiftCard: number }>(
        "SELECT isGiftCard FROM transactions WHERE id = 't1'",
      ),
    ).toEqual({ isGiftCard: 0 });
  });

  test('opens a budget migrated by a newer stock release', async () => {
    // A newer stock release ships a migration this fork has not merged
    // yet. Its validator then requires every migration it knows to be
    // applied, so a tracked fork-only id would fail here with
    // `out-of-sync-migrations`.
    const futureDir = nativeFs.mkdtempSync(
      path.join(os.tmpdir(), 'fork-schema-future-'),
    );
    try {
      for (const name of nativeFs.readdirSync(MIGRATIONS_DIR)) {
        nativeFs.copyFileSync(
          path.join(MIGRATIONS_DIR, name),
          path.join(futureDir, name),
        );
      }
      nativeFs.writeFileSync(
        path.join(futureDir, '1799999999999_future.sql'),
        'CREATE TABLE future_x (id TEXT PRIMARY KEY);\n',
      );
      await withMigrationsDir(futureDir, async () => {
        await migrate(db.getDatabase());
      });
    } finally {
      nativeFs.rmSync(futureDir, { recursive: true, force: true });
    }

    await migrateWithRealMigrations();
    expect(await pendingMigrations()).toEqual([]);
    expect(flagColumn()).toBeDefined();
    expect(giftCardColumn()).toBeDefined();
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
  test('no legacy fork migration file is shipped', async () => {
    const ids = (await getMigrationList(MIGRATIONS_DIR)).map(migrationId);
    for (const id of LEGACY_FORK_MIGRATIONS) {
      expect(ids).not.toContain(id);
    }
  });

  test.each(['flag', 'isGiftCard'])(
    'no shipped migration adds transactions.%s',
    column => {
      // If upstream ever adds its own column of this name, its ADD COLUMN
      // would fail on fork budgets: `ensureForkSchema` must then defer to it
      const pattern = new RegExp(
        `ALTER\\s+TABLE\\s+transactions\\s+ADD\\s+COLUMN\\s+"?${column}"?\\b`,
        'i',
      );
      const offenders = nativeFs
        .readdirSync(MIGRATIONS_DIR)
        .filter(name =>
          pattern.test(
            nativeFs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8'),
          ),
        );
      expect(offenders).toEqual([]);
    },
  );
});
