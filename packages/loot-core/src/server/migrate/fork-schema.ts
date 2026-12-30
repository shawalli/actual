// Fork-only schema (shawalli/actual). Deliberately NOT a migration:
// stock Actual rejects a budget whose `__migrations__` holds an id it
// doesn't ship (as corruption before the additive-only cutoff, and as
// "touched by a newer version" after it, which fails as soon as stock
// has a migration of its own pending). Keeping fork columns out of
// `__migrations__` lets fork budgets open in any stock release and
// keeps upstream's migration list untouched across syncs. See #25.
import type { Database } from '#platform/server/sqlite';
import * as sqlite from '#platform/server/sqlite';

// The id fork releases up to v26.8.1.1 recorded when they added the
// `transactions.flag` column via `1767402763853_add_flag_column.sql`
export const LEGACY_FORK_FLAG_MIGRATION = 1767402763853;

// Runs before migration validation. Budgets created or opened by older
// fork releases recorded the legacy id; the column it added stays, only
// the row goes. A no-op when the row is absent.
export function removeLegacyForkMigrations(db: Database): void {
  sqlite.runQuery(db, 'DELETE FROM __migrations__ WHERE id = ?', [
    LEGACY_FORK_FLAG_MIGRATION,
  ]);
}

// Runs after upstream migrations, before views are rebuilt. Additive
// only: a nullable column without a default, which stock clients ignore.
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
  if (!columns.some(column => column.name === 'flag')) {
    sqlite.execQuery(db, 'ALTER TABLE transactions ADD COLUMN flag TEXT');
  }
}
