// fork: people-tags (fork-only file)
//
// Raw-SQL access to the fork-only `people` and `people_family_members`
// tables (created by `ensureForkSchema`). Kept out of `db/index.ts` so that
// file stays close to upstream. Writes go through the generic CRDT helpers,
// so they sync and are undoable like any other table.
import { all, delete_, insertWithUUID, update } from '#server/db';
import type { DbFamilyMember, DbPerson, DbTransaction } from '#server/db';

const PERSON_COLUMNS = `id, kind, handle, first_name, last_name, handle_custom,
  color, description, hidden, tombstone, classified`;

/** Non-tombstoned people and families. */
export function getPeople() {
  return all<DbPerson>(
    `SELECT ${PERSON_COLUMNS} FROM people WHERE tombstone = 0`,
  );
}

/** Every row, tombstoned ones included. */
export function getAllPeople() {
  return all<DbPerson>(`SELECT ${PERSON_COLUMNS} FROM people`);
}

/**
 * Non-tombstoned rows ordered oldest first: by the timestamp of the row's
 * first CRDT message, then by id. Both are the same on every device, so
 * merging duplicates picks the same survivor everywhere. Rows without
 * messages (syncing disabled) sort after those with them.
 */
export function getPeopleOldestFirst() {
  return all<DbPerson>(
    `SELECT ${PERSON_COLUMNS.replace(/(\w+)/g, 'p.$1')}
     FROM people p
     LEFT JOIN (
       SELECT row, MIN(timestamp) AS created
       FROM messages_crdt
       WHERE dataset = 'people'
       GROUP BY row
     ) m ON m.row = p.id
     WHERE p.tombstone = 0
     ORDER BY m.created IS NULL, m.created, p.id`,
  );
}

export function insertPerson(
  person: Omit<DbPerson, 'id' | 'tombstone' | 'classified'> & {
    id?: DbPerson['id'];
    classified?: DbPerson['classified'];
  },
): Promise<DbPerson['id']> {
  return insertWithUUID('people', person);
}

export function updatePerson(person: Partial<DbPerson> & Pick<DbPerson, 'id'>) {
  return update('people', person);
}

export function deletePerson(person: Pick<DbPerson, 'id'>) {
  return delete_('people', person.id);
}

/** Non-tombstoned membership rows. */
export function getFamilyMembers() {
  return all<DbFamilyMember>(
    `SELECT id, family_id, person_id, tombstone
     FROM people_family_members
     WHERE tombstone = 0`,
  );
}

export function insertFamilyMember(
  member: Pick<DbFamilyMember, 'family_id' | 'person_id'>,
): Promise<DbFamilyMember['id']> {
  return insertWithUUID('people_family_members', member);
}

export function updateFamilyMember(
  member: Partial<DbFamilyMember> & Pick<DbFamilyMember, 'id'>,
) {
  return update('people_family_members', member);
}

export function deleteFamilyMember(member: Pick<DbFamilyMember, 'id'>) {
  return delete_('people_family_members', member.id);
}

/**
 * Transactions whose notes may mention a person. Callers still have to
 * check the notes with the people-tag grammar.
 */
export function findPeopleNotes() {
  return all<{ id: DbTransaction['id']; notes: string }>(
    `SELECT id, notes
     FROM transactions
     WHERE tombstone = 0 AND notes LIKE ?`,
    ['%@%'],
  );
}
