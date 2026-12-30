// fork: people-tags (fork-only file)
//
// The `hasPeople` / `hasFamilies` ops: AQL (filters) and in-memory
// evaluation (rules), which must agree.
import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { app as peopleApp } from '#server/people/app';
import { Condition } from '#server/rules';
import { q } from '#shared/query';

import {
  conditionsToAQL,
  insertRule,
  loadRules,
  resetState,
  runRules,
} from './transaction-rules';

const people = peopleApp.handlers;

beforeEach(async () => {
  await global.emptyDatabase()();
  resetState();
  await loadMappings();
  await loadRules();
  await db.insertAccount({ id: 'acct', name: 'Bank' });
});

type Op = 'hasPeople' | 'hasFamilies';

let nextId = 0;
async function insertNotes(...notes: string[]) {
  const ids: string[] = [];
  for (const note of notes) {
    ids.push(
      await db.insertTransaction({
        // Padded so ordering by id keeps insertion order
        id: `t${String(nextId++).padStart(4, '0')}`,
        account: 'acct',
        date: '2024-01-01',
        amount: -100,
        notes: note,
      }),
    );
  }
  return ids;
}

// The notes matched by the AQL filter, in insertion order
async function viaAql(op: Op, value: string[]) {
  const { filters } = conditionsToAQL([{ field: 'notes', op, value }]);
  const { data } = await aqlQuery(
    q('transactions')
      .filter({ $and: filters })
      .select(['id', 'notes'])
      .orderBy('id'),
  );
  return (data as Array<{ notes: string }>).map(row => row.notes);
}

// The notes matched by in-memory evaluation
function viaEval(op: Op, value: string[], notes: string[]) {
  const condition = new Condition(op, 'notes', value, null);
  return notes.filter(note => condition.eval({ notes: note }));
}

// Checks both paths give `expected` for `notes` (already inserted)
async function expectMatches(
  op: Op,
  value: string[],
  notes: string[],
  expected: string[],
) {
  expect(await viaAql(op, value)).toEqual(expected);
  expect(viaEval(op, value, notes)).toEqual(expected);
}

async function setup() {
  const jane = await people['people-create']({
    firstName: 'Jane',
    lastName: 'Smith',
  });
  const joe = await people['people-create']({ handle: 'Joe' });
  const ann = await people['people-create']({ handle: 'ann' });
  const smiths = await people['people-create']({
    kind: 'family',
    lastName: 'Smith',
    handle: 'smiths',
    memberIds: [jane.id, joe.id],
  });
  return { jane, joe, ann, smiths };
}

describe('hasPeople', () => {
  test("matches only the person's own handle, case-insensitively", async () => {
    const { jane } = await setup();
    const notes = [
      'lunch with @Jane-Smith.',
      '@JANE-SMITH and @joe',
      'dinner @smiths',
      'mail jane-smith@example.com',
      'escaped @@jane-smith',
      '#jane-smith is a tag',
      '@jane-smith-jones',
    ];
    await insertNotes(...notes);

    await expectMatches('hasPeople', [jane.id], notes, [
      'lunch with @Jane-Smith.',
      '@JANE-SMITH and @joe',
    ]);
  });

  test('needs every selected person (AND)', async () => {
    const { jane, joe } = await setup();
    const notes = ['@jane-smith', '@joe', '@joe and @jane-smith'];
    await insertNotes(...notes);

    await expectMatches('hasPeople', [jane.id, joe.id], notes, [
      '@joe and @jane-smith',
    ]);
  });

  test('a family note does not match its members (no upward expansion)', async () => {
    const { jane } = await setup();
    const notes = ['dinner @smiths'];
    await insertNotes(...notes);

    await expectMatches('hasPeople', [jane.id], notes, []);
  });

  test('keeps working after a rename', async () => {
    const { joe } = await setup();
    const notes = ['@Joe paid'];
    await insertNotes(...notes);

    await people['people-rename']({ id: joe.id, handle: 'joseph' });

    expect(await viaAql('hasPeople', [joe.id])).toEqual(['@joseph paid']);
    expect(viaEval('hasPeople', [joe.id], ['@joseph paid', '@Joe'])).toEqual([
      '@joseph paid',
    ]);
  });

  test('a couple converted to a family still matches its own handle', async () => {
    const couple = await people['people-create']({ handle: 'joejanesmith' });
    const notes = ['@joejanesmith dinner', '@joe-smith lunch'];
    await insertNotes(...notes);

    await people['people-convert-to-family']({
      id: couple.id,
      lastName: 'Smith',
      members: [{ firstName: 'Joe' }],
    });

    await expectMatches('hasPeople', [couple.id], notes, [
      '@joejanesmith dinner',
    ]);
  });

  test('a deleted person still matches their notes', async () => {
    const { ann } = await setup();
    const notes = ['@ann'];
    await insertNotes(...notes);

    await people['people-delete']({ id: ann.id });

    await expectMatches('hasPeople', [ann.id], notes, ['@ann']);
  });

  test('an unknown id matches nothing', async () => {
    const notes = ['@ann'];
    await insertNotes(...notes);

    await expectMatches('hasPeople', ['nope'], notes, []);
  });
});

describe('hasFamilies', () => {
  test("matches the family's handle or any member's", async () => {
    const { smiths } = await setup();
    const notes = [
      'dinner @Smiths',
      'lunch @jane-smith',
      'coffee @joe',
      'gift for @ann',
      'smiths@example.com',
    ];
    await insertNotes(...notes);

    await expectMatches('hasFamilies', [smiths.id], notes, [
      'dinner @Smiths',
      'lunch @jane-smith',
      'coffee @joe',
    ]);
  });

  test('needs every selected family (AND)', async () => {
    const { smiths, ann } = await setup();
    const lees = await people['people-create']({
      kind: 'family',
      lastName: 'Lee',
      memberIds: [ann.id],
    });
    const notes = ['@joe', '@ann', '@joe and @ann', '@smiths @lee-family'];
    await insertNotes(...notes);

    await expectMatches('hasFamilies', [smiths.id, lees.id], notes, [
      '@joe and @ann',
      '@smiths @lee-family',
    ]);
  });

  test('membership changes apply to existing rules and filters', async () => {
    const { smiths, jane, ann } = await setup();
    const notes = ['@ann', '@jane-smith'];
    await insertNotes(...notes);
    await expectMatches('hasFamilies', [smiths.id], notes, ['@jane-smith']);

    await people['families-set-members']({
      familyId: smiths.id,
      personIds: [ann.id],
    });

    await expectMatches('hasFamilies', [smiths.id], notes, ['@ann']);

    // A rule loaded before the change follows it too
    await insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ field: 'notes', op: 'hasFamilies', value: [smiths.id] }],
      actions: [{ op: 'set', field: 'category', value: 'family' }],
    });
    const run = async (note: string) =>
      (await runRules({ account: 'acct', notes: note })).category;
    expect(await run('@ann')).toBe('family');
    expect(await run('@jane-smith')).toBeUndefined();

    await people['families-set-members']({
      familyId: smiths.id,
      personIds: [jane.id],
    });
    expect(await run('@ann')).toBeUndefined();
    expect(await run('@jane-smith')).toBe('family');
  });

  test('a deleted member no longer counts', async () => {
    const { smiths, joe } = await setup();
    const notes = ['@joe'];
    await insertNotes(...notes);

    await people['people-delete']({ id: joe.id });

    await expectMatches('hasFamilies', [smiths.id], notes, []);
  });

  test('works with handles that contain periods', async () => {
    const jd = await people['people-create']({ handle: 'j.doe' });
    const does = await people['people-create']({
      kind: 'family',
      lastName: 'Doe',
      memberIds: [jd.id],
    });
    const notes = ['@J.Doe.', '@jxdoe', '@j'];
    await insertNotes(...notes);

    await expectMatches('hasFamilies', [does.id], notes, ['@J.Doe.']);
  });
});

describe('parsing', () => {
  test.each([[[]], ['jane'], [['']], [null]])('rejects %j', async value => {
    expect(() => new Condition('hasPeople', 'notes', value, null)).toThrow();
    expect(
      conditionsToAQL([{ field: 'notes', op: 'hasFamilies', value }]).errors,
    ).toEqual(['no-empty-array']);
  });

  test('is only valid on notes', () => {
    for (const field of ['payee_name', 'imported_payee', 'flag']) {
      expect(() => new Condition('hasPeople', field, ['x'], null)).toThrow(
        /Invalid condition operator/,
      );
    }
  });
});
