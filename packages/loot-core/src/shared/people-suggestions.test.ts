// fork: people-tags (fork-only file)
import { suggestPeopleValues } from './people-suggestions';

const jane = {
  id: 'jane',
  kind: 'person' as const,
  handle: 'jane-smith',
  firstName: 'Jane',
  lastName: 'Smith',
};
const joe = {
  id: 'joe',
  kind: 'person' as const,
  handle: 'joe',
  firstName: 'Joe',
  lastName: 'Smith',
};
const ann = {
  id: 'ann',
  kind: 'person' as const,
  handle: 'ann',
  firstName: 'Ann',
  lastName: 'Lee',
};
const smiths = {
  id: 'smiths',
  kind: 'family' as const,
  handle: 'smiths',
  lastName: 'Smith',
  memberIds: ['jane', 'joe'],
};
const does = {
  id: 'does',
  kind: 'family' as const,
  handle: 'does',
  lastName: 'Doe',
  memberIds: ['jane'],
};
const people = [jane, joe, ann, smiths, does];

describe('suggestPeopleValues: people', () => {
  test('matches handle, names and full name, ignoring case and @', () => {
    expect(suggestPeopleValues('@JANE', people, 'people')).toEqual([
      { type: 'person', id: 'jane' },
    ]);
    expect(suggestPeopleValues('ann lee', people, 'people')).toEqual([
      { type: 'person', id: 'ann' },
    ]);
  });

  test('a family suggests its members and an all-members entry', () => {
    expect(suggestPeopleValues('@smiths', people, 'people')).toEqual([
      { type: 'member', id: 'jane', familyId: 'smiths' },
      { type: 'member', id: 'joe', familyId: 'smiths' },
      { type: 'all-members', familyId: 'smiths', ids: ['jane', 'joe'] },
    ]);
  });

  test('direct matches come first and win over member entries', () => {
    expect(suggestPeopleValues('smith', people, 'people')).toEqual([
      { type: 'person', id: 'jane' },
      { type: 'person', id: 'joe' },
      { type: 'all-members', familyId: 'smiths', ids: ['jane', 'joe'] },
    ]);
  });

  test('never suggests a family as a value', () => {
    const types = suggestPeopleValues('do', people, 'people').map(s => s.type);
    expect(types).not.toContain('family');
    expect(suggestPeopleValues('does', people, 'people')).toEqual([
      { type: 'member', id: 'jane', familyId: 'does' },
      { type: 'all-members', familyId: 'does', ids: ['jane'] },
    ]);
  });

  test('an empty query lists people only', () => {
    expect(suggestPeopleValues('', people, 'people')).toEqual([
      { type: 'person', id: 'jane' },
      { type: 'person', id: 'joe' },
      { type: 'person', id: 'ann' },
    ]);
  });
});

describe('suggestPeopleValues: families', () => {
  test('a person suggests the families that contain them', () => {
    expect(suggestPeopleValues('jane', people, 'families')).toEqual([
      { type: 'family-of', id: 'smiths', personId: 'jane' },
      { type: 'family-of', id: 'does', personId: 'jane' },
    ]);
  });

  test('a person in no family gives a hint', () => {
    expect(suggestPeopleValues('@ann', people, 'families')).toEqual([
      { type: 'no-family', personId: 'ann' },
    ]);
  });

  test('a direct family match wins over the same family via a person', () => {
    // Jane Smith matches too: Smiths is already listed, Does comes via her
    expect(suggestPeopleValues('smith', people, 'families')).toEqual([
      { type: 'family', id: 'smiths' },
      { type: 'family-of', id: 'does', personId: 'jane' },
    ]);
  });

  test('never suggests a person as a value', () => {
    const types = suggestPeopleValues('joe', people, 'families').map(
      s => s.type,
    );
    expect(types).toEqual(['family-of']);
  });

  test('an empty query lists families only', () => {
    expect(suggestPeopleValues('', people, 'families')).toEqual([
      { type: 'family', id: 'smiths' },
      { type: 'family', id: 'does' },
    ]);
  });
});
