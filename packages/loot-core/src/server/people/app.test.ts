// fork: people-tags (fork-only file)
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import * as peopleDb from '#server/db/people';
import {
  ALREADY_A_FAMILY,
  app,
  DUPLICATE_HANDLE,
  INVALID_HANDLE,
  INVALID_MOVE_TARGET,
  MEMBERS_MUST_BE_PEOPLE,
  NOT_A_FAMILY,
} from '#server/people/app';
import { clearUndo, undo } from '#server/undo';

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
  clearUndo();
  await db.insertAccount({ id: 'account-1', name: 'Account 1' });
});

const handlers = app.handlers;

async function insertTransaction(notes: string) {
  return await db.insertTransaction({
    account: 'account-1',
    date: '2024-01-01',
    amount: -1000,
    notes,
  });
}

async function getNotes(id: string) {
  const transaction = await db.first<{ notes: string }>(
    'SELECT notes FROM transactions WHERE id = ?',
    [id],
  );
  return transaction?.notes;
}

async function getRow(id: string) {
  return db.first<db.DbPerson>('SELECT * FROM people WHERE id = ?', [id]);
}

async function activeMembers() {
  return (await peopleDb.getFamilyMembers())
    .map(({ family_id, person_id }) => ({ family_id, person_id }))
    .sort((a, b) =>
      `${a.family_id}|${a.person_id}`.localeCompare(
        `${b.family_id}|${b.person_id}`,
      ),
    );
}

async function insertRow(
  id: string,
  handle: string,
  kind: 'person' | 'family' = 'person',
) {
  return peopleDb.insertPerson({
    id,
    kind,
    handle,
    first_name: null,
    last_name: null,
    handle_custom: 1,
    hidden: 0,
  });
}

describe('people app', () => {
  describe('people-create', () => {
    it('generates the handle from the name', async () => {
      const person = await handlers['people-create']({
        firstName: ' Mary Ann ',
        lastName: "O'Brien",
      });

      expect(person).toEqual(
        expect.objectContaining({
          kind: 'person',
          handle: 'mary-ann-obrien',
          firstName: 'Mary Ann',
          lastName: "O'Brien",
          handleCustom: false,
        }),
      );
      expect(await getRow(person.id)).toEqual(
        expect.objectContaining({
          handle: 'mary-ann-obrien',
          handle_custom: 0,
        }),
      );
    });

    it('keeps a custom handle as entered, without the @', async () => {
      const person = await handlers['people-create']({
        firstName: 'Shawn',
        lastName: 'Wallis',
        handle: ' @Shawn ',
      });

      expect(person).toEqual(
        expect.objectContaining({ handle: 'Shawn', handleCustom: true }),
      );
    });

    it('stores handles in NFC', async () => {
      const person = await handlers['people-create']({
        handle: 'jose\u0301',
      });

      expect(person.handle).toBe('jos\u00e9');
      expect((await getRow(person.id))?.handle).toBe('jos\u00e9');
    });

    it('treats a handle equal to the generated one as not custom', async () => {
      const person = await handlers['people-create']({
        firstName: 'Jane',
        lastName: 'Smith',
        handle: 'jane-smith',
      });

      expect(person.handleCustom).toBe(false);
    });

    it('creates a family with the default handle and members', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const family = await handlers['people-create']({
        kind: 'family',
        firstName: 'ignored',
        lastName: 'Smith',
        memberIds: [jane.id, jane.id],
      });

      expect(family).toEqual(
        expect.objectContaining({
          kind: 'family',
          handle: 'smith-family',
          firstName: null,
          lastName: 'Smith',
          handleCustom: false,
          memberIds: [jane.id],
        }),
      );
      expect(await activeMembers()).toEqual([
        { family_id: family.id, person_id: jane.id },
      ]);
    });

    it.each(['two words', 'bad!', '-dash', 'a--b', ''])(
      'rejects the invalid handle %j',
      async handle => {
        await expect(handlers['people-create']({ handle })).rejects.toThrow(
          INVALID_HANDLE,
        );
      },
    );

    it('rejects a name that generates no handle', async () => {
      await expect(
        handlers['people-create']({ firstName: '!!!' }),
      ).rejects.toThrow(INVALID_HANDLE);
    });

    it('rejects a duplicate handle case-insensitively', async () => {
      await handlers['people-create']({ handle: 'shawn' });

      await expect(
        handlers['people-create']({ handle: '@SHAWN' }),
      ).rejects.toThrow(DUPLICATE_HANDLE);
    });

    it('rejects a duplicate handle across people and families', async () => {
      await handlers['people-create']({ handle: 'smiths' });

      await expect(
        handlers['people-create']({
          kind: 'family',
          lastName: 'Smith',
          handle: 'Smiths',
        }),
      ).rejects.toThrow(DUPLICATE_HANDLE);
    });

    it('revives a deleted row with the same handle', async () => {
      const first = await handlers['people-create']({ handle: 'shawn' });
      await handlers['people-delete']({ id: first.id });

      const second = await handlers['people-create']({
        handle: 'Shawn',
        description: 'back',
      });

      expect(second.id).toBe(first.id);
      expect(await getRow(first.id)).toEqual(
        expect.objectContaining({
          handle: 'Shawn',
          description: 'back',
          tombstone: 0,
        }),
      );
    });

    it('rejects members that are not people', async () => {
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Jones',
      });

      await expect(
        handlers['people-create']({
          kind: 'family',
          lastName: 'Smith',
          memberIds: [family.id],
        }),
      ).rejects.toThrow(MEMBERS_MUST_BE_PEOPLE);
      await expect(
        handlers['people-create']({ handle: 'solo', memberIds: [] }),
      ).rejects.toThrow(NOT_A_FAMILY);
    });
  });

  describe('people-get', () => {
    it('returns live rows sorted, with current family members', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const john = await handlers['people-create']({ firstName: 'John' });
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
        memberIds: [jane.id, john.id],
      });
      await handlers['people-delete']({ id: john.id });
      await handlers['people-hide-all']([jane.id]);

      expect(await handlers['people-get']()).toEqual([
        expect.objectContaining({ id: jane.id, hidden: true }),
        expect.objectContaining({ id: family.id, memberIds: [jane.id] }),
      ]);
    });
  });

  describe('people-rename-preview', () => {
    it('counts the transactions a rename would rewrite', async () => {
      const { id } = await handlers['people-create']({ handle: 'shawn' });
      await insertTransaction('Lunch with @Shawn and @shawn.');
      await insertTransaction('Coffee @SHAWN');
      await insertTransaction('Dinner @shawn-junior');
      await insertTransaction('shawn@example.com and @@shawn');
      await insertTransaction('no people here');

      expect(
        await handlers['people-rename-preview']({ id, handle: 'sp' }),
      ).toBe(2);
    });

    it('counts 0 when nothing mentions the handle', async () => {
      const { id } = await handlers['people-create']({ handle: 'shawn' });
      await insertTransaction('no people here');

      expect(
        await handlers['people-rename-preview']({ id, handle: '@sp' }),
      ).toBe(0);
    });

    it('counts 0 for the handle it already has', async () => {
      const { id } = await handlers['people-create']({ handle: 'shawn' });
      await insertTransaction('with @shawn');

      expect(
        await handlers['people-rename-preview']({ id, handle: 'shawn' }),
      ).toBe(0);
    });

    it('counts a casing-only change, which rewrites notes', async () => {
      const { id } = await handlers['people-create']({ handle: 'shawn' });
      await insertTransaction('with @shawn');

      expect(
        await handlers['people-rename-preview']({ id, handle: 'Shawn' }),
      ).toBe(1);
    });

    it('rejects an invalid handle and an unknown id, and changes nothing', async () => {
      const { id } = await handlers['people-create']({ handle: 'shawn' });
      const transaction = await insertTransaction('with @shawn');

      await expect(
        handlers['people-rename-preview']({ id, handle: 'bad handle' }),
      ).rejects.toThrow(INVALID_HANDLE);
      await expect(
        handlers['people-rename-preview']({ id: 'nope', handle: 'sp' }),
      ).rejects.toThrow();
      expect(await getNotes(transaction)).toBe('with @shawn');
      expect((await getRow(id))?.handle).toBe('shawn');
    });
  });

  describe('people-rename', () => {
    it('rewrites the handle in notes, case-insensitively', async () => {
      const { id } = await handlers['people-create']({
        firstName: 'Shawn',
        lastName: 'Wallis',
        handle: 'shawn',
      });
      const mentioned = await insertTransaction(
        'Lunch with @Shawn and @shawn. Ask @@shawn or shawn@example.com',
      );
      const longer = await insertTransaction('Dinner @shawn-junior #food');
      const untouched = await insertTransaction('no people here');

      await handlers['people-rename']({ id, handle: '@SP' });

      expect(await getNotes(mentioned)).toBe(
        'Lunch with @SP and @SP. Ask @@shawn or shawn@example.com',
      );
      expect(await getNotes(longer)).toBe('Dinner @shawn-junior #food');
      expect(await getNotes(untouched)).toBe('no people here');
      expect(await getRow(id)).toEqual(
        expect.objectContaining({ handle: 'SP', handle_custom: 1 }),
      );
    });

    it('rewrites casing-only changes', async () => {
      const { id } = await handlers['people-create']({ handle: 'shawn' });
      const transaction = await insertTransaction('with @shawn');

      await handlers['people-rename']({ id, handle: 'Shawn' });

      expect(await getNotes(transaction)).toBe('with @Shawn');
    });

    it('resets to a generated handle', async () => {
      const { id } = await handlers['people-create']({
        firstName: 'Jane',
        lastName: 'Smith',
        handle: 'janie',
      });

      await handlers['people-rename']({ id, handle: 'jane-smith' });

      expect(await getRow(id)).toEqual(
        expect.objectContaining({ handle: 'jane-smith', handle_custom: 0 }),
      );
    });

    it('renames a family', async () => {
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
      });
      const transaction = await insertTransaction('Gift for @smith-family');

      await handlers['people-rename']({ id: family.id, handle: 'smiths' });

      expect(await getNotes(transaction)).toBe('Gift for @smiths');
      expect((await getRow(family.id))?.handle_custom).toBe(1);
    });

    it('rejects invalid and duplicate handles', async () => {
      const { id } = await handlers['people-create']({ handle: 'shawn' });
      await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
      });

      await expect(
        handlers['people-rename']({ id, handle: 'two words' }),
      ).rejects.toThrow(INVALID_HANDLE);
      await expect(
        handlers['people-rename']({ id, handle: 'Smith-Family' }),
      ).rejects.toThrow(DUPLICATE_HANDLE);
    });

    it('is undone in one step', async () => {
      const { id } = await handlers['people-create']({ handle: 'shawn' });
      const first = await insertTransaction('@shawn paid');
      const second = await insertTransaction('owed by @Shawn');

      await handlers['people-rename']({ id, handle: 'sp' });
      expect(await getNotes(first)).toBe('@sp paid');

      await undo();

      expect(await getRow(id)).toEqual(
        expect.objectContaining({ handle: 'shawn', handle_custom: 1 }),
      );
      expect(await getNotes(first)).toBe('@shawn paid');
      expect(await getNotes(second)).toBe('owed by @Shawn');
    });
  });

  describe('people-update', () => {
    it('regenerates a generated handle and rewrites notes', async () => {
      const { id } = await handlers['people-create']({
        firstName: 'Jane',
        lastName: 'Smith',
      });
      const transaction = await insertTransaction('with @jane-smith');

      await handlers['people-update']({ id, lastName: 'Doe' });

      expect(await getRow(id)).toEqual(
        expect.objectContaining({
          last_name: 'Doe',
          handle: 'jane-doe',
          handle_custom: 0,
        }),
      );
      expect(await getNotes(transaction)).toBe('with @jane-doe');
    });

    it('keeps a custom handle when the name changes', async () => {
      const { id } = await handlers['people-create']({
        firstName: 'Jane',
        lastName: 'Smith',
        handle: 'janie',
      });
      const transaction = await insertTransaction('with @janie');

      await handlers['people-update']({ id, lastName: 'Doe' });

      expect(await getRow(id)).toEqual(
        expect.objectContaining({ last_name: 'Doe', handle: 'janie' }),
      );
      expect(await getNotes(transaction)).toBe('with @janie');
    });

    it('regenerates a family handle from the family name', async () => {
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
      });

      await handlers['people-update']({ id: family.id, lastName: 'Jones' });

      expect((await getRow(family.id))?.handle).toBe('jones-family');
    });

    it('rejects a name whose generated handle is taken', async () => {
      await handlers['people-create']({ firstName: 'Jane', lastName: 'Doe' });
      const { id } = await handlers['people-create']({
        firstName: 'Jane',
        lastName: 'Smith',
      });

      await expect(
        handlers['people-update']({ id, lastName: 'Doe' }),
      ).rejects.toThrow(DUPLICATE_HANDLE);
      expect(await getRow(id)).toEqual(
        expect.objectContaining({ last_name: 'Smith', handle: 'jane-smith' }),
      );
    });

    it('updates color, description and hidden without a rename', async () => {
      const { id } = await handlers['people-create']({ handle: 'shawn' });

      await handlers['people-update']({
        id,
        color: ' #ff0000 ',
        description: 'me',
        hidden: true,
      });

      expect(await getRow(id)).toEqual(
        expect.objectContaining({
          handle: 'shawn',
          color: '#ff0000',
          description: 'me',
          hidden: 1,
        }),
      );
    });
  });

  describe('people-delete', () => {
    it('tombstones the row and its memberships, leaving notes', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const john = await handlers['people-create']({ firstName: 'John' });
      const smiths = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
        memberIds: [jane.id, john.id],
      });
      const does = await handlers['people-create']({
        kind: 'family',
        lastName: 'Doe',
        memberIds: [jane.id],
      });
      const transaction = await insertTransaction('with @jane');

      await handlers['people-delete']({ id: jane.id });

      expect((await getRow(jane.id))?.tombstone).toBe(1);
      expect(await activeMembers()).toEqual([
        { family_id: smiths.id, person_id: john.id },
      ]);
      expect(await getNotes(transaction)).toBe('with @jane');

      await handlers['people-delete-all']([smiths.id, does.id]);
      expect(await activeMembers()).toEqual([]);
      expect(await handlers['people-get']()).toEqual([
        expect.objectContaining({ id: john.id }),
      ]);
    });

    it('hides and unhides', async () => {
      const a = await handlers['people-create']({ handle: 'a' });
      const b = await handlers['people-create']({ handle: 'b' });

      await handlers['people-hide-all']([a.id, b.id]);
      expect((await getRow(a.id))?.hidden).toBe(1);
      expect((await getRow(b.id))?.hidden).toBe(1);

      await handlers['people-unhide-all']([a.id]);
      expect((await getRow(a.id))?.hidden).toBe(0);
      expect((await getRow(b.id))?.hidden).toBe(1);
    });
  });

  describe('people-discover', () => {
    it('creates people for unknown handles in notes', async () => {
      await handlers['people-create']({ handle: 'Known' });
      await insertTransaction('With @mary-ann-obrien and @known');
      await insertTransaction('@KNOWN again, mail a@b.com, @@esc');

      const people = await handlers['people-discover']();

      expect(people.map(person => person.handle)).toEqual([
        'Known',
        'mary-ann-obrien',
      ]);
      expect(people[1]).toEqual(
        expect.objectContaining({
          kind: 'person',
          firstName: 'Mary',
          lastName: 'Ann Obrien',
          handleCustom: false,
        }),
      );
    });

    it('merges duplicate handles into the oldest row', async () => {
      // Two offline devices each created `@jane` and a Smith family
      await insertRow('a-jane', 'jane');
      await insertRow('b-jane', 'Jane');
      await insertRow('c-john', 'john');
      await insertRow('d-smiths', 'smiths', 'family');
      await insertRow('e-smiths', 'SMITHS', 'family');
      await peopleDb.insertFamilyMember({
        family_id: 'd-smiths',
        person_id: 'a-jane',
      });
      await peopleDb.insertFamilyMember({
        family_id: 'e-smiths',
        person_id: 'b-jane',
      });
      await peopleDb.insertFamilyMember({
        family_id: 'e-smiths',
        person_id: 'c-john',
      });

      const people = await handlers['people-discover']();

      expect(people.map(person => person.id)).toEqual([
        'a-jane',
        'c-john',
        'd-smiths',
      ]);
      expect((await getRow('b-jane'))?.tombstone).toBe(1);
      expect((await getRow('e-smiths'))?.tombstone).toBe(1);
      expect(await activeMembers()).toEqual([
        { family_id: 'd-smiths', person_id: 'a-jane' },
        { family_id: 'd-smiths', person_id: 'c-john' },
      ]);
    });

    it('drops memberships when a person and a family share a handle', async () => {
      await insertRow('a-jane', 'jane');
      await insertRow('b-jane', 'jane', 'family');
      await peopleDb.insertFamilyMember({
        family_id: 'b-jane',
        person_id: 'a-jane',
      });

      await handlers['people-discover']();

      expect((await getRow('b-jane'))?.tombstone).toBe(1);
      expect(await activeMembers()).toEqual([]);
    });
  });

  describe('families-move-members', () => {
    async function memberIdsOf(familyId: string) {
      return (await peopleDb.getFamilyMembers())
        .filter(member => member.family_id === familyId)
        .map(member => member.person_id)
        .sort();
    }

    it('adds people to an existing family and keeps its members', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const john = await handlers['people-create']({ firstName: 'John' });
      const jim = await handlers['people-create']({ firstName: 'Jim' });
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
        memberIds: [jane.id],
      });

      const id = await handlers['families-move-members']({
        familyId: family.id,
        personIds: [jane.id, john.id, jim.id],
      });

      expect(id).toBe(family.id);
      expect(await memberIdsOf(family.id)).toEqual(
        [jane.id, john.id, jim.id].sort(),
      );
      // Jane was already in, so she keeps her one row
      expect(
        (await peopleDb.getFamilyMembers()).filter(
          member => member.person_id === jane.id,
        ),
      ).toHaveLength(1);
    });

    it('moves a person out of the families they were in', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const john = await handlers['people-create']({ firstName: 'John' });
      const smiths = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
        memberIds: [jane.id, john.id],
      });
      const does = await handlers['people-create']({
        kind: 'family',
        lastName: 'Doe',
        memberIds: [jane.id],
      });
      const lees = await handlers['people-create']({
        kind: 'family',
        lastName: 'Lee',
      });

      await handlers['families-move-members']({
        familyId: lees.id,
        personIds: [jane.id],
      });

      expect(await memberIdsOf(lees.id)).toEqual([jane.id]);
      expect(await memberIdsOf(smiths.id)).toEqual([john.id]);
      expect(await memberIdsOf(does.id)).toEqual([]);
    });

    it('creates a new family and moves the people into it', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const john = await handlers['people-create']({ firstName: 'John' });
      const smiths = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
        memberIds: [jane.id],
      });

      const id = await handlers['families-move-members']({
        personIds: [jane.id, john.id],
        newFamily: { lastName: 'Doe', color: '#112233' },
      });

      expect(await getRow(id)).toEqual(
        expect.objectContaining({
          kind: 'family',
          handle: 'doe-family',
          last_name: 'Doe',
          color: '#112233',
        }),
      );
      expect(await memberIdsOf(id)).toEqual([jane.id, john.id].sort());
      expect(await memberIdsOf(smiths.id)).toEqual([]);
    });

    it('clears the legacy flag of a person who is moved', async () => {
      const row = await handlers['people-create']({ firstName: 'Legacy' });
      db.runQuery('UPDATE people SET legacy = 1 WHERE id = ?', [row.id]);
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
      });

      await handlers['families-move-members']({
        familyId: family.id,
        personIds: [row.id],
      });

      expect((await getRow(row.id))?.legacy).toBe(0);
    });

    it('changes nothing when the new family handle is taken', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const smiths = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
        memberIds: [jane.id],
      });

      await expect(
        handlers['families-move-members']({
          personIds: [jane.id],
          newFamily: { lastName: 'Smith' },
        }),
      ).rejects.toThrow(DUPLICATE_HANDLE);

      expect(await memberIdsOf(smiths.id)).toEqual([jane.id]);
    });

    it('rejects families as members, and creates nothing', async () => {
      const smiths = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
      });
      const before = (await peopleDb.getPeople()).length;

      await expect(
        handlers['families-move-members']({
          personIds: [smiths.id],
          newFamily: { lastName: 'Doe' },
        }),
      ).rejects.toThrow(MEMBERS_MUST_BE_PEOPLE);

      expect((await peopleDb.getPeople()).length).toBe(before);
    });

    it('needs exactly one of an existing family or a new one', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const smiths = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
      });

      await expect(
        handlers['families-move-members']({ personIds: [jane.id] }),
      ).rejects.toThrow(INVALID_MOVE_TARGET);
      await expect(
        handlers['families-move-members']({
          personIds: [jane.id],
          familyId: smiths.id,
          newFamily: { lastName: 'Doe' },
        }),
      ).rejects.toThrow(INVALID_MOVE_TARGET);
    });

    it('rejects a person as the target family', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const john = await handlers['people-create']({ firstName: 'John' });

      await expect(
        handlers['families-move-members']({
          familyId: john.id,
          personIds: [jane.id],
        }),
      ).rejects.toThrow(NOT_A_FAMILY);
    });

    it('is undone in one step, new family included', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const smiths = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
        memberIds: [jane.id],
      });
      clearUndo();

      const id = await handlers['families-move-members']({
        personIds: [jane.id],
        newFamily: { lastName: 'Doe' },
      });
      expect(await memberIdsOf(id)).toEqual([jane.id]);

      await undo();

      expect(await memberIdsOf(smiths.id)).toEqual([jane.id]);
      expect(await getRow(id)).toEqual(
        expect.objectContaining({ tombstone: 1 }),
      );
      expect(await memberIdsOf(id)).toEqual([]);
    });
  });

  describe('families-set-members', () => {
    it('inserts and tombstones only the changed rows', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const john = await handlers['people-create']({ firstName: 'John' });
      const jim = await handlers['people-create']({ firstName: 'Jim' });
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
        memberIds: [jane.id, john.id],
      });
      const janeRow = (await peopleDb.getFamilyMembers()).find(
        member => member.person_id === jane.id,
      );

      const result = await handlers['families-set-members']({
        familyId: family.id,
        personIds: [jane.id, jim.id, jim.id],
      });

      expect(result).toEqual([jane.id, jim.id]);
      const rows = await db.all<db.DbFamilyMember>(
        'SELECT * FROM people_family_members',
      );
      expect(rows).toHaveLength(3);
      expect(rows).toEqual(
        expect.arrayContaining([
          { ...janeRow, tombstone: 0 },
          expect.objectContaining({ person_id: john.id, tombstone: 1 }),
          expect.objectContaining({ person_id: jim.id, tombstone: 0 }),
        ]),
      );
    });

    it('collapses duplicate rows for one person', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
      });
      await peopleDb.insertFamilyMember({
        family_id: family.id,
        person_id: jane.id,
      });
      await peopleDb.insertFamilyMember({
        family_id: family.id,
        person_id: jane.id,
      });

      await handlers['families-set-members']({
        familyId: family.id,
        personIds: [jane.id],
      });

      expect(await activeMembers()).toEqual([
        { family_id: family.id, person_id: jane.id },
      ]);
    });

    it('rejects a non-family or non-person members', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
      });

      await expect(
        handlers['families-set-members']({
          familyId: jane.id,
          personIds: [],
        }),
      ).rejects.toThrow(NOT_A_FAMILY);
      await expect(
        handlers['families-set-members']({
          familyId: family.id,
          personIds: [family.id],
        }),
      ).rejects.toThrow(MEMBERS_MUST_BE_PEOPLE);
    });

    it('is undoable', async () => {
      const jane = await handlers['people-create']({ firstName: 'Jane' });
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
        memberIds: [jane.id],
      });

      await handlers['families-set-members']({
        familyId: family.id,
        personIds: [],
      });
      expect(await activeMembers()).toEqual([]);

      await undo();
      expect(await activeMembers()).toEqual([
        { family_id: family.id, person_id: jane.id },
      ]);
    });
  });
  describe('handles with periods', () => {
    it('creates and renames them like any other handle', async () => {
      const { id } = await handlers['people-create']({
        firstName: 'Joe',
        lastName: 'Smith',
        handle: '@J.Smith',
      });
      const transaction = await insertTransaction('with @j.smith. and @j');

      await handlers['people-rename']({ id, handle: 'joe.s' });

      expect(await getNotes(transaction)).toBe('with @joe.s. and @j');
      await expect(
        handlers['people-create']({ handle: 'JOE.S' }),
      ).rejects.toThrow(DUPLICATE_HANDLE);
      await expect(
        handlers['people-create']({ handle: 'joe..s' }),
      ).rejects.toThrow(INVALID_HANDLE);
    });

    it('are discovered from notes', async () => {
      await insertTransaction('paid by @joe.jane-smith.');

      expect(await handlers['people-discover']()).toEqual([
        expect.objectContaining({
          handle: 'joe.jane-smith',
          firstName: 'Joe',
          lastName: 'Jane Smith',
        }),
      ]);
    });
  });

  describe('families with the same name', () => {
    it('needs a custom handle for the second family', async () => {
      await handlers['people-create']({ kind: 'family', lastName: 'Smith' });

      await expect(
        handlers['people-create']({ kind: 'family', lastName: 'Smith' }),
      ).rejects.toThrow(DUPLICATE_HANDLE);

      const second = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith',
        handle: 'smiths-joe-jane',
      });
      expect(second).toEqual(
        expect.objectContaining({
          handle: 'smiths-joe-jane',
          handleCustom: true,
        }),
      );
    });
  });

  describe('people-convert-to-family', () => {
    it('turns a couple into a family with new members', async () => {
      const couple = await handlers['people-create']({
        handle: 'joejanesmith',
      });
      const extended = await handlers['people-create']({
        kind: 'family',
        lastName: 'Smith Clan',
        memberIds: [couple.id],
      });
      const transaction = await insertTransaction('dinner @joejanesmith');

      const family = await handlers['people-convert-to-family']({
        id: couple.id,
        lastName: 'Smith',
        members: [
          { firstName: 'Joe' },
          { firstName: 'Jane', lastName: 'Doe', handle: '@jane.d' },
        ],
      });

      expect(family).toEqual(
        expect.objectContaining({
          id: couple.id,
          kind: 'family',
          handle: 'joejanesmith',
          lastName: 'Smith',
          handleCustom: true,
        }),
      );
      expect(await getNotes(transaction)).toBe('dinner @joejanesmith');
      const people = await handlers['people-get']();
      expect(people).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            handle: 'joe-smith',
            firstName: 'Joe',
            lastName: 'Smith',
            handleCustom: false,
          }),
          expect.objectContaining({
            handle: 'jane.d',
            lastName: 'Doe',
            handleCustom: true,
          }),
          expect.objectContaining({ id: extended.id, memberIds: [] }),
        ]),
      );
      const memberHandles = people
        .filter(person => family.memberIds?.includes(person.id))
        .map(person => person.handle);
      expect(memberHandles.sort()).toEqual(['jane.d', 'joe-smith']);
    });

    it('renames the handle and rewrites notes', async () => {
      const couple = await handlers['people-create']({
        handle: 'joejanesmith',
      });
      const existing = await handlers['people-create']({ firstName: 'Jane' });
      const transaction = await insertTransaction('@joejanesmith paid');

      const family = await handlers['people-convert-to-family']({
        id: couple.id,
        lastName: 'Smith',
        handle: 'smith-family',
        memberIds: [existing.id],
      });

      expect(family).toEqual(
        expect.objectContaining({
          handle: 'smith-family',
          handleCustom: false,
          memberIds: [existing.id],
        }),
      );
      expect(await getNotes(transaction)).toBe('@smith-family paid');
    });

    it('is undone in one step', async () => {
      const couple = await handlers['people-create']({ handle: 'joejane' });
      const transaction = await insertTransaction('@joejane paid');

      await handlers['people-convert-to-family']({
        id: couple.id,
        lastName: 'Smith',
        handle: 'smiths',
        members: [{ firstName: 'Joe' }, { firstName: 'Jane' }],
      });
      await undo();

      expect(await handlers['people-get']()).toEqual([
        expect.objectContaining({
          id: couple.id,
          kind: 'person',
          handle: 'joejane',
        }),
      ]);
      expect(await getNotes(transaction)).toBe('@joejane paid');
      expect(await activeMembers()).toEqual([]);
    });

    it('rejects colliding member handles and bad targets', async () => {
      const couple = await handlers['people-create']({ handle: 'joejane' });
      await handlers['people-create']({ firstName: 'Joe', lastName: 'Smith' });
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Jones',
      });

      await expect(
        handlers['people-convert-to-family']({
          id: couple.id,
          lastName: 'Smith',
          members: [{ firstName: 'Joe' }],
        }),
      ).rejects.toThrow(DUPLICATE_HANDLE);
      await expect(
        handlers['people-convert-to-family']({
          id: couple.id,
          members: [{ handle: 'jj' }, { handle: 'JJ' }],
        }),
      ).rejects.toThrow(DUPLICATE_HANDLE);
      await expect(
        handlers['people-convert-to-family']({
          id: couple.id,
          members: [{ handle: 'JoeJane' }],
        }),
      ).rejects.toThrow(DUPLICATE_HANDLE);
      await expect(
        handlers['people-convert-to-family']({ id: family.id }),
      ).rejects.toThrow(ALREADY_A_FAMILY);
      await expect(
        handlers['people-convert-to-family']({
          id: couple.id,
          memberIds: [couple.id],
        }),
      ).rejects.toThrow(MEMBERS_MUST_BE_PEOPLE);
      expect((await getRow(couple.id))?.kind).toBe('person');
    });
  });

  describe('legacy handles', () => {
    it('marks only handles found in notes as legacy', async () => {
      const created = await handlers['people-create']({ handle: 'shawn' });
      await insertTransaction('with @joejanesmith and @shawn');

      const people = await handlers['people-discover']();

      expect(people).toEqual([
        expect.objectContaining({ handle: 'joejanesmith', legacy: true }),
        expect.objectContaining({ id: created.id, legacy: false }),
      ]);
    });

    it('resolves as a person, keeping the handle from the notes', async () => {
      await insertTransaction('lunch @joesmith');
      const [found] = await handlers['people-discover']();

      await handlers['people-update']({
        id: found.id,
        firstName: 'Joe',
        lastName: 'Smith',
        legacy: false,
      });

      expect(await getRow(found.id)).toEqual(
        expect.objectContaining({
          handle: 'joesmith',
          first_name: 'Joe',
          last_name: 'Smith',
          handle_custom: 1,
          legacy: 0,
        }),
      );
    });

    it('a resolved generated handle follows later name changes', async () => {
      const transaction = await insertTransaction('lunch @joe-smith');
      const [found] = await handlers['people-discover']();

      await handlers['people-update']({
        id: found.id,
        firstName: 'Joe',
        lastName: 'Smith',
        legacy: false,
      });
      expect((await getRow(found.id))?.handle_custom).toBe(0);

      await handlers['people-update']({ id: found.id, firstName: 'Joseph' });
      expect((await getRow(found.id))?.handle).toBe('joseph-smith');
      expect(await getNotes(transaction)).toBe('lunch @joseph-smith');
    });

    it('resolves a family and the existing people picked as members', async () => {
      await insertTransaction('@joejanesmith with @joe and @jane-doe');
      const found = await handlers['people-discover']();
      const byHandle = (handle: string) =>
        found.find(person => person.handle === handle)?.id ?? '';

      await handlers['people-convert-to-family']({
        id: byHandle('joejanesmith'),
        lastName: 'Smith',
        memberIds: [byHandle('joe')],
        members: [{ firstName: 'Jane' }],
      });

      const people = await handlers['people-get']();
      expect(
        people.map(({ handle, kind, legacy }) => ({
          handle,
          kind,
          legacy,
        })),
      ).toEqual([
        { handle: 'jane-doe', kind: 'person', legacy: true },
        { handle: 'jane-smith', kind: 'person', legacy: false },
        { handle: 'joe', kind: 'person', legacy: false },
        { handle: 'joejanesmith', kind: 'family', legacy: false },
      ]);
    });

    it('resolves people added with families-set-members', async () => {
      await insertTransaction('@ann');
      const [ann] = await handlers['people-discover']();
      const family = await handlers['people-create']({
        kind: 'family',
        lastName: 'Lee',
      });

      await handlers['families-set-members']({
        familyId: family.id,
        personIds: [ann.id],
      });

      expect((await getRow(ann.id))?.legacy).toBe(0);
    });

    it('leaves rows that never set the column alone', async () => {
      // A row synced from a device that doesn't know the column
      await insertRow('p-synced', 'synced');

      expect(await handlers['people-get']()).toEqual([
        expect.objectContaining({ id: 'p-synced', legacy: false }),
      ]);
    });
  });

  describe('families-suggest-handles', () => {
    it('skips taken handles and numbers the default', async () => {
      await handlers['people-create']({ kind: 'family', lastName: 'Smith' });
      const joe = await handlers['people-create']({
        firstName: 'Joe',
        lastName: 'Smith',
      });

      expect(
        await handlers['families-suggest-handles']({
          lastName: 'Smith',
          memberIds: [joe.id],
          memberFirstNames: ['Jane'],
        }),
      ).toEqual([
        'smith-family-2',
        'smiths',
        'joe-jane-smith',
        'smiths-joe-jane',
      ]);
    });

    it('uses the first part of an unnamed member handle', async () => {
      await insertRow('p-joe', 'joe.s');

      expect(
        await handlers['families-suggest-handles']({
          lastName: 'Smith',
          memberIds: ['p-joe'],
        }),
      ).toContain('joe-smith');
    });

    it("doesn't count the excluded row's handle as taken", async () => {
      const couple = await handlers['people-create']({ handle: 'smiths' });

      expect(
        await handlers['families-suggest-handles']({ lastName: 'Smith' }),
      ).toEqual(['smith-family']);
      expect(
        await handlers['families-suggest-handles']({
          lastName: 'Smith',
          exceptId: couple.id,
        }),
      ).toEqual(['smith-family', 'smiths']);
    });
  });
});
