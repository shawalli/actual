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
import { findAdditiveViolations, snapshotSchema } from './schema-diff';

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

function tableColumns(table: string): ColumnInfo[] {
  return db.runQuery<ColumnInfo>(`PRAGMA table_info(${table})`, [], true);
}

function transactionsColumn(name: string): ColumnInfo | undefined {
  return tableColumns('transactions').find(column => column.name === name);
}

const FORK_TABLE_COLUMNS: Record<string, string[]> = {
  people: [
    'id',
    'kind',
    'handle',
    'first_name',
    'last_name',
    'handle_custom',
    'color',
    'description',
    'hidden',
    'tombstone',
    'classified',
  ],
  people_family_members: ['id', 'family_id', 'person_id', 'tombstone'],
};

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

// Real migrations dir plus extra files (name -> SQL), in a temp dir that
// is removed after the test
const tmpDirs: string[] = [];

function createMigrationsDir(extraFiles: Record<string, string>): string {
  const dir = nativeFs.mkdtempSync(path.join(os.tmpdir(), 'fork-schema-'));
  tmpDirs.push(dir);
  for (const name of nativeFs.readdirSync(MIGRATIONS_DIR)) {
    nativeFs.copyFileSync(
      path.join(MIGRATIONS_DIR, name),
      path.join(dir, name),
    );
  }
  for (const [name, sql] of Object.entries(extraFiles)) {
    nativeFs.writeFileSync(path.join(dir, name), `${sql}\n`);
  }
  return dir;
}

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    nativeFs.rmSync(dir, { recursive: true, force: true });
  }
});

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
    const stockDir = createMigrationsDir({
      '1799999999999_future.sql':
        'CREATE TABLE future_x (id TEXT PRIMARY KEY);',
    });
    await withMigrationsDir(stockDir, async () => {
      await migrate(db.getDatabase());
    });
    // Stock has neither fork column
    db.execQuery('ALTER TABLE transactions DROP COLUMN flag');
    db.execQuery('ALTER TABLE transactions DROP COLUMN isGiftCard');
    expect(flagColumn()).toBeUndefined();
    expect(giftCardColumn()).toBeUndefined();

    await migrateWithRealMigrations();
    expect(await pendingMigrations()).toEqual([]);
    expect(flagColumn()).toBeDefined();
    expect(giftCardColumn()).toBeDefined();
  });

  // Pins why the fork keeps its columns out of __migrations__: if upstream
  // ever relaxes the validator, this fails and the policy can be revisited
  test('a tracked fork-only migration breaks opening a newer stock budget', async () => {
    const stockDir = createMigrationsDir({
      '1799999999999_future.sql':
        'CREATE TABLE future_x (id TEXT PRIMARY KEY);',
    });
    const forkDir = createMigrationsDir({
      '1790000000000_fork_only.sql':
        'ALTER TABLE transactions ADD COLUMN fork_only TEXT;',
    });
    await withMigrationsDir(stockDir, async () => {
      await migrate(db.getDatabase());
    });

    await expect(
      withMigrationsDir(forkDir, async () => {
        await migrate(db.getDatabase());
      }),
    ).rejects.toThrow('out-of-sync-migrations');
  });

  test('adding the fork columns is an additive schema change', async () => {
    await migrateWithRealMigrations();
    db.execQuery('ALTER TABLE transactions DROP COLUMN flag');
    db.execQuery('ALTER TABLE transactions DROP COLUMN isGiftCard');
    const before = snapshotSchema(db.getDatabase());

    ensureForkSchema(db.getDatabase());

    const after = snapshotSchema(db.getDatabase());
    expect(
      findAdditiveViolations(before, after, new Set(['messages_pending'])),
    ).toEqual([]);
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

  test.each(['people', 'people_family_members'])(
    'a new budget gets the %s table',
    async table => {
      await migrateWithRealMigrations();
      expect(tableColumns(table).map(column => column.name)).toEqual(
        FORK_TABLE_COLUMNS[table],
      );
    },
  );

  test('adds `classified` to a people table created without it', async () => {
    await migrateWithRealMigrations();
    db.runQuery("INSERT INTO people (id, handle) VALUES ('p1', 'shawn')");
    db.execQuery('ALTER TABLE people DROP COLUMN classified');

    ensureForkSchema(db.getDatabase());

    expect(
      await db.first("SELECT handle, classified FROM people WHERE id = 'p1'"),
    ).toEqual({ handle: 'shawn', classified: 0 });
  });

  test('the people tables have no unique index (CRDT-safe)', async () => {
    await migrateWithRealMigrations();
    for (const table of Object.keys(FORK_TABLE_COLUMNS)) {
      const indexes = db.runQuery<{ unique: number; origin: string }>(
        `PRAGMA index_list(${table})`,
        [],
        true,
      );
      // `pk` is the primary key's own index
      expect(
        indexes.filter(index => index.unique && index.origin !== 'pk'),
      ).toEqual([]);
    }
  });

  test('re-running keeps the people rows', async () => {
    await migrateWithRealMigrations();
    db.runQuery(
      "INSERT INTO people (id, handle, first_name) VALUES ('p1', 'shawn', 'Shawn')",
    );
    db.runQuery(
      "INSERT INTO people_family_members (id, family_id, person_id) VALUES ('m1', 'f1', 'p1')",
    );

    await migrateWithRealMigrations();
    ensureForkSchema(db.getDatabase());
    expect(await pendingMigrations()).toEqual([]);
    expect(
      await db.first(
        "SELECT kind, handle, handle_custom, hidden, tombstone FROM people WHERE id = 'p1'",
      ),
    ).toEqual({
      kind: 'person',
      handle: 'shawn',
      handle_custom: 0,
      hidden: 0,
      tombstone: 0,
    });
    expect(
      await db.first(
        "SELECT family_id, person_id, tombstone FROM people_family_members WHERE id = 'm1'",
      ),
    ).toEqual({ family_id: 'f1', person_id: 'p1', tombstone: 0 });
  });

  test('adding the people tables is an additive schema change', async () => {
    await migrateWithRealMigrations();
    db.execQuery('DROP TABLE people');
    db.execQuery('DROP TABLE people_family_members');
    const before = snapshotSchema(db.getDatabase());

    ensureForkSchema(db.getDatabase());

    const after = snapshotSchema(db.getDatabase());
    expect(
      findAdditiveViolations(before, after, new Set(['messages_pending'])),
    ).toEqual([]);
    expect(tableColumns('people')).not.toEqual([]);
    expect(tableColumns('people_family_members')).not.toEqual([]);
  });

  test('ignores a database without a transactions table', async () => {
    await sqlite.init();
    const bareDb = await sqlite.openDatabase(':memory:');

    expect(() => ensureForkSchema(bareDb)).not.toThrow();
    expect(
      sqlite.runQuery(
        bareDb,
        "SELECT name FROM sqlite_master WHERE name IN ('transactions', 'people', 'people_family_members')",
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

  test.each(['people', 'people_family_members'])(
    'no shipped migration creates the %s table',
    table => {
      // A stock table of this name would make `CREATE TABLE IF NOT EXISTS`
      // silently keep upstream's columns: the fork must then adopt it
      const pattern = new RegExp(
        `CREATE\\s+TABLE\\s+(IF\\s+NOT\\s+EXISTS\\s+)?"?${table}"?\\b`,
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
