// fork: people-tags (fork-only file)
//
// Handlers for people-tags (`@handle`) and families. People and families
// share the `people` table, so one case-insensitive handle namespace covers
// both. Structure follows `server/tags/app.ts`.
import { createApp } from '#server/app';
import * as db from '#server/db';
import * as peopleDb from '#server/db/people';
import { mutator } from '#server/mutators';
import { batchMessages } from '#server/sync';
import { undoable } from '#server/undo';
import {
  extractPeopleFromText,
  generateFamilyHandle,
  generateHandle,
  isValidHandle,
  normalizeHandle,
  renamePersonInNotes,
  splitHandle,
  suggestFamilyHandles,
} from '#shared/people';
import type { PersonEntity } from '#types/models';

export type PeopleHandlers = {
  'people-get': typeof getPeople;
  'people-create': typeof createPerson;
  'people-update': typeof updatePerson;
  'people-rename': typeof renamePerson;
  'people-rename-preview': typeof previewRename;
  'people-delete': typeof deletePerson;
  'people-delete-all': typeof deleteAllPeople;
  'people-hide-all': typeof hideAllPeople;
  'people-unhide-all': typeof unhideAllPeople;
  'people-discover': typeof discoverPeople;
  'families-set-members': typeof setFamilyMembers;
  'families-move-members': typeof moveToFamily;
  'people-convert-to-family': typeof convertToFamily;
  'families-suggest-handles': typeof suggestHandles;
};

export const app = createApp<PeopleHandlers>();
app.method('people-get', getPeople);
app.method('people-create', mutator(undoable(createPerson)));
app.method('people-update', mutator(undoable(updatePerson)));
app.method('people-rename', mutator(undoable(renamePerson)));
app.method('people-rename-preview', previewRename);
app.method('people-delete', mutator(undoable(deletePerson)));
app.method('people-delete-all', mutator(undoable(deleteAllPeople)));
app.method('people-hide-all', mutator(undoable(hideAllPeople)));
app.method('people-unhide-all', mutator(undoable(unhideAllPeople)));
app.method('people-discover', mutator(discoverPeople));
app.method('families-set-members', mutator(undoable(setFamilyMembers)));
app.method('families-move-members', mutator(undoable(moveToFamily)));
app.method('people-convert-to-family', mutator(undoable(convertToFamily)));
app.method('families-suggest-handles', suggestHandles);

export const INVALID_HANDLE = 'Invalid handle';
export const DUPLICATE_HANDLE =
  'A person or family with that handle already exists';
export const NOT_FOUND = 'Person not found';
export const NOT_A_FAMILY = 'Not a family';
export const MEMBERS_MUST_BE_PEOPLE = 'Family members must be people';
export const ALREADY_A_FAMILY = 'Already a family';
export const INVALID_MOVE_TARGET =
  'Give either an existing family or the details of a new one';

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

function toEntity(
  row: db.DbPerson,
  members: db.DbFamilyMember[],
  activeIds: Set<string>,
): PersonEntity {
  const entity: PersonEntity = {
    id: row.id,
    kind: row.kind === 'family' ? 'family' : 'person',
    handle: row.handle,
    firstName: row.first_name ?? null,
    lastName: row.last_name ?? null,
    handleCustom: !!row.handle_custom,
    color: row.color ?? null,
    description: row.description ?? null,
    hidden: !!row.hidden,
    legacy: !!row.legacy,
  };
  if (entity.kind === 'family') {
    entity.memberIds = [
      ...new Set(
        members
          .filter(m => m.family_id === row.id && activeIds.has(m.person_id))
          .map(m => m.person_id),
      ),
    ];
  }
  return entity;
}

async function getPeople(): Promise<PersonEntity[]> {
  const rows = await peopleDb.getPeople();
  const members = await peopleDb.getFamilyMembers();
  const activeIds = new Set(rows.map(row => row.id));
  return rows
    .map(row => toEntity(row, members, activeIds))
    .sort((a, b) => collator.compare(a.handle, b.handle));
}

// Handles arrive from the UI or from notes: drop a leading `@` and
// surrounding whitespace, and store NFC so comparisons are stable.
function cleanHandle(handle: string | null | undefined): string {
  return (handle ?? '').trim().replace(/^@+/, '').normalize('NFC');
}

function cleanName(name: string | null | undefined): string | null {
  const trimmed = (name ?? '').trim();
  return trimmed ? trimmed : null;
}

function defaultHandle(
  kind: PersonEntity['kind'],
  firstName: string | null | undefined,
  lastName: string | null | undefined,
): string {
  return kind === 'family'
    ? generateFamilyHandle(lastName ?? '')
    : generateHandle(firstName ?? '', lastName ?? '');
}

function assertValidHandle(handle: string) {
  if (!isValidHandle(handle)) {
    throw new Error(INVALID_HANDLE);
  }
}

function assertUniqueHandle(
  rows: db.DbPerson[],
  handle: string,
  exceptId?: string,
) {
  const key = normalizeHandle(handle);
  if (
    rows.some(row => row.id !== exceptId && normalizeHandle(row.handle) === key)
  ) {
    throw new Error(DUPLICATE_HANDLE);
  }
}

type CreatePersonInput = Partial<
  Pick<
    PersonEntity,
    | 'kind'
    | 'handle'
    | 'firstName'
    | 'lastName'
    | 'color'
    | 'description'
    | 'memberIds'
  >
>;

async function createPerson({
  kind = 'person',
  handle: requestedHandle,
  firstName: rawFirstName,
  lastName: rawLastName,
  color = null,
  description = null,
  memberIds,
}: CreatePersonInput): Promise<PersonEntity> {
  const firstName = kind === 'family' ? null : cleanName(rawFirstName);
  const lastName = cleanName(rawLastName);
  const generated = defaultHandle(kind, firstName, lastName);
  const handle = cleanHandle(requestedHandle) || generated;
  assertValidHandle(handle);

  const allRows = await peopleDb.getAllPeople();
  const active = allRows.filter(row => !row.tombstone);
  assertUniqueHandle(active, handle);

  if (memberIds && kind !== 'family') {
    throw new Error(NOT_A_FAMILY);
  }
  const personIds = memberIds ? validMemberIds(active, memberIds) : [];

  const fields = {
    kind,
    handle,
    first_name: firstName,
    last_name: lastName,
    handle_custom: handle === generated ? 0 : 1,
    color: color ? color.trim() : null,
    description,
    hidden: 0,
    // Created by the user, so not a legacy handle
    legacy: 0,
  } satisfies Omit<db.DbPerson, 'id' | 'tombstone'>;

  // Like tags, re-creating a deleted handle revives its row, so filters
  // and rules that point at the old id keep working.
  const key = normalizeHandle(handle);
  const deleted = allRows.find(
    row => row.tombstone && normalizeHandle(row.handle) === key,
  );

  let id: string = deleted?.id ?? '';
  await batchMessages(async () => {
    if (deleted) {
      await peopleDb.updatePerson({ id: deleted.id, ...fields, tombstone: 0 });
    } else {
      id = await peopleDb.insertPerson(fields);
    }
    if (kind === 'family') {
      // A revived family's old memberships were tombstoned with it
      await addMembers(active, id, personIds);
    }
  });

  return {
    id,
    kind,
    handle,
    firstName,
    lastName,
    handleCustom: !!fields.handle_custom,
    color: fields.color,
    description,
    hidden: false,
    legacy: false,
    ...(kind === 'family' ? { memberIds: personIds } : {}),
  };
}

type UpdatePersonInput = Pick<PersonEntity, 'id'> &
  Partial<
    Pick<PersonEntity, 'firstName' | 'lastName' | 'color' | 'description'>
  > & { hidden?: boolean; legacy?: boolean };

/**
 * Updates names, color, description, hidden or legacy. While the handle
 * is still the generated one, a name change regenerates it and rewrites the
 * notes. Use `people-rename` to set a custom handle.
 *
 * Resolving a legacy row as a person (`legacy: false` on a row marked
 * `legacy`) keeps its handle even when names are set in the same call: the
 * handle came from the notes, so it's only renamed when the user asks. Use
 * `people-convert-to-family` to resolve a legacy row as a family.
 */
async function updatePerson({
  id,
  firstName,
  lastName,
  color,
  description,
  hidden,
  legacy,
}: UpdatePersonInput): Promise<PersonEntity['id']> {
  const active = await peopleDb.getPeople();
  const existing = active.find(row => row.id === id);
  if (!existing) {
    throw new Error(NOT_FOUND);
  }
  const kind = existing.kind === 'family' ? 'family' : 'person';

  const fields: Partial<db.DbPerson> = {};
  if (firstName !== undefined && kind === 'person') {
    fields.first_name = cleanName(firstName);
  }
  if (lastName !== undefined) {
    fields.last_name = cleanName(lastName);
  }
  if (color !== undefined) {
    fields.color = color ? color.trim() : null;
  }
  if (description !== undefined) {
    fields.description = description;
  }
  if (hidden !== undefined) {
    fields.hidden = hidden ? 1 : 0;
  }
  if (legacy !== undefined) {
    fields.legacy = legacy ? 1 : 0;
  }
  const resolvingLegacy = !!existing.legacy && fields.legacy === 0;

  const namesChanged =
    ('first_name' in fields && fields.first_name !== existing.first_name) ||
    ('last_name' in fields && fields.last_name !== existing.last_name);

  let newHandle: string | null = null;
  const generated = defaultHandle(
    kind,
    'first_name' in fields ? fields.first_name : existing.first_name,
    'last_name' in fields ? fields.last_name : existing.last_name,
  );
  if (resolvingLegacy && namesChanged) {
    fields.handle_custom = existing.handle === generated ? 0 : 1;
  } else if (namesChanged && !existing.handle_custom) {
    // A name with nothing usable keeps the current handle
    if (generated && generated !== existing.handle) {
      assertUniqueHandle(active, generated, id);
      newHandle = generated;
    }
  }

  await batchMessages(async () => {
    if (Object.keys(fields).length > 0) {
      await peopleDb.updatePerson({ id, ...fields });
    }
    if (newHandle) {
      await rewriteHandle(existing, newHandle, 0);
    }
  });

  return id;
}

/**
 * Sets a person's or family's handle and rewrites every note that mentions
 * the old one. The handle counts as custom unless it equals the generated
 * one, so passing the generated handle resets it.
 */
async function renamePerson({
  id,
  handle: requestedHandle,
}: Pick<PersonEntity, 'id' | 'handle'>): Promise<PersonEntity['id']> {
  const handle = cleanHandle(requestedHandle);
  assertValidHandle(handle);

  const active = await peopleDb.getPeople();
  const existing = active.find(row => row.id === id);
  if (!existing) {
    throw new Error(NOT_FOUND);
  }
  const generated = defaultHandle(
    existing.kind,
    existing.first_name,
    existing.last_name,
  );
  const handleCustom = handle === generated ? 0 : 1;
  if (existing.handle === handle) {
    if (existing.handle_custom !== handleCustom) {
      await peopleDb.updatePerson({ id, handle_custom: handleCustom });
    }
    return id;
  }
  assertUniqueHandle(active, handle, id);

  await batchMessages(async () => {
    await rewriteHandle(existing, handle, handleCustom);
  });

  return id;
}

// Must run inside `batchMessages` so the row and the notes change together
async function rewriteHandle(
  existing: db.DbPerson,
  handle: string,
  handleCustom: 0 | 1,
) {
  await peopleDb.updatePerson({
    id: existing.id,
    handle,
    handle_custom: handleCustom,
  });

  for (const { id, notes } of await notesMentioning(existing.handle)) {
    const renamed = renamePersonInNotes(notes, existing.handle, handle);
    if (renamed !== notes) {
      await db.updateTransaction({ id, notes: renamed });
    }
  }
}

// Transactions whose notes mention `handle`, compared case-insensitively.
// Shared by the rename and by its preview, so the count shown matches what the
// rename rewrites.
async function notesMentioning(handle: string) {
  const key = normalizeHandle(handle);
  const mentioning: Array<{ id: string; notes: string }> = [];
  for (const row of await peopleDb.findPeopleNotes()) {
    if (
      extractPeopleFromText(row.notes).some(h => normalizeHandle(h) === key)
    ) {
      mentioning.push(row);
    }
  }
  return mentioning;
}

/**
 * How many transactions a rename to `handle` would rewrite: the ones whose
 * notes mention the row's current handle. Read-only. A handle equal to the
 * current one (ignoring case) changes nothing, so it counts 0 unless the
 * casing differs, which does rewrite the notes.
 */
async function previewRename({
  id,
  handle: requestedHandle,
}: Pick<PersonEntity, 'id' | 'handle'>): Promise<number> {
  const handle = cleanHandle(requestedHandle);
  assertValidHandle(handle);

  const existing = (await peopleDb.getPeople()).find(row => row.id === id);
  if (!existing) {
    throw new Error(NOT_FOUND);
  }
  if (existing.handle === handle) {
    return 0;
  }
  return (await notesMentioning(existing.handle)).length;
}

// Deleting a person or family also drops its memberships. Notes are left
// as they are, same as tags.
async function tombstonePeople(ids: Array<PersonEntity['id']>) {
  const targets = new Set(ids);
  const members = await peopleDb.getFamilyMembers();
  await batchMessages(async () => {
    for (const id of targets) {
      await peopleDb.deletePerson({ id });
    }
    for (const member of members) {
      if (targets.has(member.family_id) || targets.has(member.person_id)) {
        await peopleDb.deleteFamilyMember(member);
      }
    }
  });
}

async function deletePerson(
  person: Pick<PersonEntity, 'id'>,
): Promise<PersonEntity['id']> {
  await tombstonePeople([person.id]);
  return person.id;
}

async function deleteAllPeople(
  ids: Array<PersonEntity['id']>,
): Promise<Array<PersonEntity['id']>> {
  await tombstonePeople(ids);
  return ids;
}

async function setHidden(ids: Array<PersonEntity['id']>, hidden: 0 | 1) {
  await batchMessages(async () => {
    for (const id of ids) {
      await peopleDb.updatePerson({ id, hidden });
    }
  });
  return ids;
}

async function hideAllPeople(ids: Array<PersonEntity['id']>) {
  return setHidden(ids, 1);
}

async function unhideAllPeople(ids: Array<PersonEntity['id']>) {
  return setHidden(ids, 0);
}

/**
 * Merges duplicate handles (left by offline devices, since the table has no
 * UNIQUE index), then creates a person for each unknown `@handle` in notes.
 */
async function discoverPeople(): Promise<PersonEntity[]> {
  await mergeDuplicates();

  const allRows = await peopleDb.getAllPeople();
  const known = new Set(
    allRows
      .filter(row => !row.tombstone)
      .map(row => normalizeHandle(row.handle)),
  );
  const deleted = new Map<string, db.DbPerson>();
  for (const row of allRows) {
    const key = normalizeHandle(row.handle);
    if (row.tombstone && !deleted.has(key)) {
      deleted.set(key, row);
    }
  }

  await batchMessages(async () => {
    for (const { notes } of await peopleDb.findPeopleNotes()) {
      for (const found of extractPeopleFromText(notes)) {
        const handle = cleanHandle(found);
        const key = normalizeHandle(handle);
        if (known.has(key) || !isValidHandle(handle)) {
          continue;
        }
        known.add(key);

        const { first, last } = splitHandle(handle);
        const fields = {
          kind: 'person',
          handle,
          first_name: first || null,
          last_name: last || null,
          handle_custom: 0,
          color: null,
          description: null,
          hidden: 0,
          // Found in notes: waits for the user to say person or family
          legacy: 1,
        } satisfies Omit<db.DbPerson, 'id' | 'tombstone'>;
        // Same as tags: a deleted handle still in notes comes back
        const revived = deleted.get(key);
        if (revived) {
          await peopleDb.updatePerson({
            id: revived.id,
            ...fields,
            tombstone: 0,
          });
        } else {
          await peopleDb.insertPerson(fields);
        }
      }
    }
  });

  return getPeople();
}

// Keeps the oldest row of each handle (the same one on every device),
// moves the duplicates' memberships onto it and tombstones the duplicates.
async function mergeDuplicates() {
  const rows = await peopleDb.getPeopleOldestFirst();
  const survivors = new Map<string, db.DbPerson>();
  const duplicates: Array<{ row: db.DbPerson; survivor: db.DbPerson }> = [];
  for (const row of rows) {
    const key = normalizeHandle(row.handle);
    const survivor = survivors.get(key);
    if (survivor) {
      duplicates.push({ row, survivor });
    } else {
      survivors.set(key, row);
    }
  }
  if (duplicates.length === 0) {
    return;
  }

  // Writes inside `batchMessages` only land when it ends, so the merge
  // tracks the memberships' current state here
  const members = new Map(
    (await peopleDb.getFamilyMembers()).map(member => [
      member.id,
      { ...member },
    ]),
  );
  const pairKey = (
    member: Pick<db.DbFamilyMember, 'family_id' | 'person_id'>,
  ) => `${member.family_id}|${member.person_id}`;

  await batchMessages(async () => {
    for (const { row, survivor } of duplicates) {
      const sameKind = row.kind === survivor.kind;
      for (const member of [...members.values()]) {
        const asPerson = member.person_id === row.id;
        const asFamily = member.family_id === row.id;
        if (!asPerson && !asFamily) {
          continue;
        }
        const target = {
          family_id: asFamily ? survivor.id : member.family_id,
          person_id: asPerson ? survivor.id : member.person_id,
        };
        const taken = [...members.values()].some(
          other => other.id !== member.id && pairKey(other) === pairKey(target),
        );
        // A family can't take a person's memberships or the reverse, and a
        // retarget must not create a second copy of a membership
        if (!sameKind || taken) {
          members.delete(member.id);
          await peopleDb.deleteFamilyMember(member);
        } else {
          Object.assign(member, target);
          await peopleDb.updateFamilyMember({ id: member.id, ...target });
        }
      }
      await peopleDb.deletePerson(row);
    }
  });
}

function validMemberIds(
  active: db.DbPerson[],
  personIds: Array<PersonEntity['id']>,
): Array<PersonEntity['id']> {
  const people = new Set(
    active.filter(row => row.kind !== 'family').map(row => row.id),
  );
  const unique = [...new Set(personIds)];
  if (unique.some(id => !people.has(id))) {
    throw new Error(MEMBERS_MUST_BE_PEOPLE);
  }
  return unique;
}

// Must run inside `batchMessages`. Picking someone as a family member
// also resolves a legacy handle as a person.
async function addMembers(
  active: db.DbPerson[],
  familyId: PersonEntity['id'],
  personIds: Array<PersonEntity['id']>,
) {
  for (const personId of personIds) {
    await peopleDb.insertFamilyMember({
      family_id: familyId,
      person_id: personId,
    });
    const row = active.find(person => person.id === personId);
    if (row?.legacy) {
      await peopleDb.updatePerson({ id: personId, legacy: 0 });
    }
  }
}

/**
 * Makes `personIds` the family's members, inserting and tombstoning only
 * the membership rows that change.
 */
async function setFamilyMembers({
  familyId,
  personIds,
}: {
  familyId: PersonEntity['id'];
  personIds: Array<PersonEntity['id']>;
}): Promise<Array<PersonEntity['id']>> {
  const active = await peopleDb.getPeople();
  const family = active.find(row => row.id === familyId);
  if (!family) {
    throw new Error(NOT_FOUND);
  }
  if (family.kind !== 'family') {
    throw new Error(NOT_A_FAMILY);
  }
  const wanted = validMemberIds(active, personIds);

  const current = (await peopleDb.getFamilyMembers()).filter(
    member => member.family_id === familyId,
  );
  const kept = new Set<string>();
  await batchMessages(async () => {
    for (const member of current) {
      if (wanted.includes(member.person_id) && !kept.has(member.person_id)) {
        kept.add(member.person_id);
      } else {
        // Removed, or a duplicate row for a person already kept
        await peopleDb.deleteFamilyMember(member);
      }
    }
    await addMembers(
      active,
      familyId,
      wanted.filter(personId => !kept.has(personId)),
    );
  });

  return wanted;
}

/**
 * Moves people into a family, an existing one (`familyId`) or a new one
 * (`newFamily`), in one undoable step. "Move" means a person leaves every
 * other family they were in; people already in the family stay as they are.
 * The people are checked before anything is created, so a bad request or a
 * taken handle changes nothing. Returns the family's id.
 */
async function moveToFamily({
  personIds,
  familyId,
  newFamily,
}: {
  personIds: Array<PersonEntity['id']>;
  familyId?: PersonEntity['id'];
  newFamily?: Pick<
    CreatePersonInput,
    'lastName' | 'handle' | 'color' | 'description'
  >;
}): Promise<PersonEntity['id']> {
  if (!!familyId === !!newFamily) {
    throw new Error(INVALID_MOVE_TARGET);
  }

  const before = await peopleDb.getPeople();
  const wanted = validMemberIds(before, personIds);
  if (familyId) {
    const family = before.find(row => row.id === familyId);
    if (!family) {
      throw new Error(NOT_FOUND);
    }
    if (family.kind !== 'family') {
      throw new Error(NOT_A_FAMILY);
    }
  }

  const targetId =
    familyId ?? (await createPerson({ ...newFamily, kind: 'family' })).id;

  // Read again: a new family has just been added
  const active = await peopleDb.getPeople();
  const memberships = await peopleDb.getFamilyMembers();
  const alreadyIn = new Set(
    memberships
      .filter(member => member.family_id === targetId)
      .map(member => member.person_id),
  );

  await batchMessages(async () => {
    for (const member of memberships) {
      if (wanted.includes(member.person_id) && member.family_id !== targetId) {
        await peopleDb.deleteFamilyMember(member);
      }
    }
    await addMembers(
      active,
      targetId,
      wanted.filter(personId => !alreadyIn.has(personId)),
    );
  });

  return targetId;
}

type NewMember = Partial<
  Pick<PersonEntity, 'firstName' | 'lastName' | 'handle'>
>;

/**
 * Turns a person row that stands for several people (`@joejanesmith`) into
 * a family, in one undoable step. The row keeps its id, so notes that
 * mention it now mention the family. The handle stays unless `handle` is
 * given, in which case the notes are rewritten as in `people-rename`.
 * `members` creates new people (their last name defaults to the family
 * name), and `memberIds` adds existing ones. Families can't contain
 * families, so the row's own memberships are dropped.
 */
async function convertToFamily({
  id,
  lastName,
  handle: requestedHandle,
  members = [],
  memberIds = [],
}: Pick<PersonEntity, 'id'> &
  Partial<Pick<PersonEntity, 'lastName' | 'handle' | 'memberIds'>> & {
    members?: NewMember[];
  }): Promise<PersonEntity> {
  const active = await peopleDb.getPeople();
  const existing = active.find(row => row.id === id);
  if (!existing) {
    throw new Error(NOT_FOUND);
  }
  if (existing.kind === 'family') {
    throw new Error(ALREADY_A_FAMILY);
  }

  const familyName =
    lastName !== undefined ? cleanName(lastName) : (existing.last_name ?? null);
  const handle = cleanHandle(requestedHandle) || existing.handle;
  assertValidHandle(handle);
  assertUniqueHandle(active, handle, id);
  const handleCustom =
    handle === generateFamilyHandle(familyName ?? '') ? 0 : 1;

  const others = active.filter(row => row.id !== id);
  const existingIds = validMemberIds(others, memberIds);

  // Handles taken so far, including the ones this call creates
  const taken: db.DbPerson[] = [...others, { ...existing, handle }];
  const newPeople = members.map(member => {
    const firstName = cleanName(member.firstName);
    const memberLastName =
      member.lastName !== undefined ? cleanName(member.lastName) : familyName;
    const generated = generateHandle(firstName ?? '', memberLastName ?? '');
    const memberHandle = cleanHandle(member.handle) || generated;
    assertValidHandle(memberHandle);
    assertUniqueHandle(taken, memberHandle);
    const fields = {
      kind: 'person',
      handle: memberHandle,
      first_name: firstName,
      last_name: memberLastName,
      handle_custom: memberHandle === generated ? 0 : 1,
      color: null,
      description: null,
      hidden: 0,
      legacy: 0,
    } satisfies Omit<db.DbPerson, 'id' | 'tombstone'>;
    taken.push({ id: '', tombstone: 0, ...fields });
    return fields;
  });

  const ownMemberships = (await peopleDb.getFamilyMembers()).filter(
    member => member.person_id === id || member.family_id === id,
  );

  const allMemberIds = [...existingIds];
  await batchMessages(async () => {
    await peopleDb.updatePerson({
      id,
      kind: 'family',
      first_name: null,
      last_name: familyName,
      handle_custom: handleCustom,
      legacy: 0,
    });
    if (handle !== existing.handle) {
      await rewriteHandle(existing, handle, handleCustom);
    }
    for (const member of ownMemberships) {
      await peopleDb.deleteFamilyMember(member);
    }
    for (const fields of newPeople) {
      allMemberIds.push(await peopleDb.insertPerson(fields));
    }
    await addMembers(active, id, allMemberIds);
  });

  return {
    id,
    kind: 'family',
    handle,
    firstName: null,
    lastName: familyName,
    handleCustom: !!handleCustom,
    color: existing.color ?? null,
    description: existing.description ?? null,
    hidden: !!existing.hidden,
    legacy: false,
    memberIds: allMemberIds,
  };
}

/**
 * Free handle options for a family, best first (see
 * `suggestFamilyHandles`). Member first names come from `memberIds` (the
 * first name, or the first part of the handle while it has none) and from
 * `memberFirstNames`, for people not created yet. `exceptId`'s own handle
 * doesn't count as taken, e.g. the couple row being converted.
 */
async function suggestHandles({
  lastName,
  memberIds = [],
  memberFirstNames = [],
  exceptId,
}: {
  lastName: string;
  memberIds?: Array<PersonEntity['id']>;
  memberFirstNames?: string[];
  exceptId?: PersonEntity['id'];
}): Promise<string[]> {
  const active = await peopleDb.getPeople();
  const taken = new Set(
    active
      .filter(row => row.id !== exceptId)
      .map(row => normalizeHandle(row.handle)),
  );
  const names = [
    ...memberIds.flatMap(memberId => {
      const row = active.find(person => person.id === memberId);
      return row ? [row.first_name || splitHandle(row.handle).first] : [];
    }),
    ...memberFirstNames,
  ];
  return suggestFamilyHandles(lastName.trim(), names, handle =>
    taken.has(normalizeHandle(handle)),
  );
}
