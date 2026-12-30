// fork: people-tags (fork-only file)
//
// A synchronous id -> handles lookup for the `hasPeople` / `hasFamilies`
// rule ops. Rule evaluation and `conditionsToAQL` are synchronous, so the
// index is built with sync queries on first use and dropped whenever a
// people table changes (locally or through sync). That way a membership
// change applies to existing rules and filters right away.
import * as db from '#server/db';
import { addSyncListener } from '#server/sync';
import { normalizeHandle } from '#shared/people';

type PeopleIndex = {
  /** Every row's handle, tombstoned ones included. */
  handles: Map<string, string>;
  /** Family id -> current members' handles. */
  members: Map<string, string[]>;
};

let index: PeopleIndex | null = null;
let unlisten: (() => void) | null = null;

const PEOPLE_TABLES = new Set(['people', 'people_family_members']);

function build(): PeopleIndex {
  const handles = new Map<string, string>();
  const members = new Map<string, string[]>();
  let rows: Array<Pick<db.DbPerson, 'id' | 'handle' | 'tombstone'>>;
  let memberships: Array<Pick<db.DbFamilyMember, 'family_id' | 'person_id'>>;
  try {
    rows = db.runQuery('SELECT id, handle, tombstone FROM people', [], true);
    memberships = db.runQuery(
      'SELECT family_id, person_id FROM people_family_members WHERE tombstone = 0',
      [],
      true,
    );
  } catch {
    // No people tables (a database `ensureForkSchema` hasn't touched)
    return { handles, members };
  }

  const live = new Set<string>();
  for (const row of rows) {
    if (row.handle) {
      handles.set(row.id, row.handle);
    }
    if (!row.tombstone) {
      live.add(row.id);
    }
  }
  for (const { family_id, person_id } of memberships) {
    const handle = handles.get(person_id);
    if (!handle || !live.has(person_id) || !live.has(family_id)) {
      continue;
    }
    const list = members.get(family_id) ?? [];
    list.push(handle);
    members.set(family_id, list);
  }
  return { handles, members };
}

function getIndex(): PeopleIndex {
  index ??= build();
  return index;
}

export function invalidatePeopleIndex() {
  index = null;
}

/**
 * Starts over for the open budget and drops the index whenever a people
 * table changes. Called when rules load.
 */
export function loadPeopleIndex() {
  invalidatePeopleIndex();
  unlisten?.();
  unlisten = addSyncListener((_oldValues, newValues) => {
    for (const table of newValues.keys()) {
      if (PEOPLE_TABLES.has(table)) {
        invalidatePeopleIndex();
        return;
      }
    }
  });
}

/**
 * The handles that count as a mention of `id`. For `hasPeople` that's only
 * the row's own handle, whatever its kind, so a rule made before a person
 * became a family keeps matching the same notes. For `hasFamilies` it's
 * the family's handle plus each current member's. Rows that were deleted
 * or merged away keep their handle, so old rules still match their notes.
 */
export function handlesFor(id: string, mode: 'people' | 'families'): string[] {
  const { handles, members } = getIndex();
  const own = handles.get(id);
  const list = own ? [own] : [];
  if (mode === 'families') {
    list.push(...(members.get(id) ?? []));
  }
  return list;
}

/** `normalizeHandle` plus NFC, for comparing handles from notes and rows. */
export function handleKey(handle: string): string {
  return normalizeHandle(handle.normalize('NFC'));
}
