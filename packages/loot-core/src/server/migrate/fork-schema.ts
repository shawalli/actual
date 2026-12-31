// Fork-only schema (shawalli/actual). Deliberately NOT migrations:
// stock Actual rejects a budget whose `__migrations__` holds an id it
// doesn't ship (as corruption before the additive-only cutoff, and as
// "touched by a newer version" after it, which fails as soon as stock
// has a migration of its own pending). Keeping fork columns out of
// `__migrations__` lets fork budgets open in any stock release and
// keeps upstream's migration list untouched across syncs. See #25.
import type { Database } from '#platform/server/sqlite';
import * as sqlite from '#platform/server/sqlite';

// Ids older fork releases recorded for columns now owned by
// `ensureForkSchema`. Each column stays; only the row is removed.
export const LEGACY_FORK_MIGRATIONS = [
  1767402763853, // 1767402763853_add_flag_column.sql (fork <= v26.8.1.1)
  1783900800000, // 1783900800000_add_gift_card_transaction_marker.sql (#15)
];

// Additive only: nullable or defaulted columns, which stock clients ignore
export const FORK_TRANSACTION_COLUMNS = [
  { name: 'flag', definition: 'TEXT' },
  { name: 'isGiftCard', definition: 'INTEGER DEFAULT 0' },
];

// People-tags (`@handle`). Families share the `people` table so one
// handle namespace covers both. No UNIQUE index on `handle`: CRDT sync
// applies each column separately, so two devices creating the same
// handle offline would make the second sync throw. The people handlers
// enforce uniqueness and `people-discover` merges duplicates instead.
export const FORK_TABLES = [
  `CREATE TABLE IF NOT EXISTS people
    (id TEXT PRIMARY KEY,
     kind TEXT DEFAULT 'person',
     handle TEXT,
     first_name TEXT,
     last_name TEXT,
     handle_custom INTEGER DEFAULT 0,
     color TEXT,
     description TEXT,
     hidden INTEGER DEFAULT 0,
     tombstone INTEGER DEFAULT 0,
     legacy INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS people_family_members
    (id TEXT PRIMARY KEY,
     family_id TEXT,
     person_id TEXT,
     tombstone INTEGER DEFAULT 0)`,
];

// `people` columns added after the table first shipped on this branch.
// `legacy` = 1 for a handle found in existing notes that the user still
// has to resolve as a person or a family. It drops to 0 once resolved.
// The default 0 means new budgets and rows the user creates ignore it.
export const FORK_PEOPLE_COLUMNS = [
  { name: 'legacy', definition: 'INTEGER DEFAULT 0' },
];

// Runs before migration validation. Budgets created or opened by older
// fork releases recorded the legacy ids. A no-op when the rows are absent.
export function removeLegacyForkMigrations(db: Database): void {
  for (const id of LEGACY_FORK_MIGRATIONS) {
    sqlite.runQuery(db, 'DELETE FROM __migrations__ WHERE id = ?', [id]);
  }
}

// Runs after upstream migrations, before views are rebuilt.
export function ensureForkSchema(db: Database): void {
  const columns = sqlite.runQuery<{ name: string }>(
    db,
    'PRAGMA table_info(transactions)',
    [],
    true,
  );
  // No transactions table: a fixture migrations dir, not a budget
  if (columns.length === 0) {
    return;
  }
  for (const { name, definition } of FORK_TRANSACTION_COLUMNS) {
    if (!columns.some(column => column.name === name)) {
      sqlite.execQuery(
        db,
        `ALTER TABLE transactions ADD COLUMN ${name} ${definition}`,
      );
    }
  }
  for (const sql of FORK_TABLES) {
    sqlite.execQuery(db, sql);
  }
  const peopleColumns = sqlite.runQuery<{ name: string }>(
    db,
    'PRAGMA table_info(people)',
    [],
    true,
  );
  for (const { name, definition } of FORK_PEOPLE_COLUMNS) {
    if (!peopleColumns.some(column => column.name === name)) {
      sqlite.execQuery(
        db,
        `ALTER TABLE people ADD COLUMN ${name} ${definition}`,
      );
    }
  }
}
