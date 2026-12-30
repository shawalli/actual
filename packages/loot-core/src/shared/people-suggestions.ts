// fork: people-tags (fork-only file)
//
// Suggestions for the "has people" and "has families" value editors.
// Typing a person in the families editor suggests their families; typing a
// family in the people editor suggests its members. The UI turns these
// into labels.
import { normalizeHandle } from './people';

type SuggestablePerson = {
  id: string;
  kind: 'person' | 'family';
  handle: string;
  firstName?: string | null;
  lastName?: string | null;
  memberIds?: string[];
};

export type PeopleValueSuggestion =
  /** A person matched directly. */
  | { type: 'person'; id: string }
  /** A member of a family that matched (people editor). */
  | { type: 'member'; id: string; familyId: string }
  /** Adds every member of a family that matched (people editor). */
  | { type: 'all-members'; familyId: string; ids: string[] }
  /** A family matched directly. */
  | { type: 'family'; id: string }
  /** A family of a person that matched (families editor). */
  | { type: 'family-of'; id: string; personId: string }
  /** A matched person who is in no family (families editor, disabled). */
  | { type: 'no-family'; personId: string };

function fold(value: string) {
  return normalizeHandle(value.normalize('NFC').trim());
}

function matches(person: SuggestablePerson, query: string) {
  if (!query) return true;
  const name = [person.firstName, person.lastName].filter(Boolean).join(' ');
  return [person.handle, person.firstName, person.lastName, name].some(
    field => !!field && fold(field).includes(query),
  );
}

/**
 * Suggestions for `query` (case-insensitive, leading `@` optional) over
 * handle, first name, last name and family name, direct matches first.
 *
 * - `people` mode never suggests a family as a value. A matching family
 *   gives one entry per member plus an "all members" entry.
 * - `families` mode never suggests a person as a value. A matching person
 *   gives the families that contain them, or a `no-family` hint.
 */
export function suggestPeopleValues(
  query: string,
  people: SuggestablePerson[],
  mode: 'people' | 'families',
): PeopleValueSuggestion[] {
  const needle = fold(query);
  const byId = new Map(people.map(person => [person.id, person]));
  const families = people.filter(person => person.kind === 'family');
  const persons = people.filter(person => person.kind === 'person');
  const memberIdsOf = (family: SuggestablePerson) =>
    (family.memberIds ?? []).filter(id => byId.get(id)?.kind === 'person');

  const suggestions: PeopleValueSuggestion[] = [];
  const seen = new Set<string>();
  const push = (suggestion: PeopleValueSuggestion, key: string) => {
    if (!seen.has(key)) {
      seen.add(key);
      suggestions.push(suggestion);
    }
  };

  if (mode === 'people') {
    for (const person of persons.filter(p => matches(p, needle))) {
      push({ type: 'person', id: person.id }, person.id);
    }
    // An empty query lists people only, not every family's members
    if (!needle) return suggestions;
    for (const family of families.filter(f => matches(f, needle))) {
      const ids = memberIdsOf(family);
      for (const id of ids) {
        push({ type: 'member', id, familyId: family.id }, id);
      }
      if (ids.length > 0) {
        push(
          { type: 'all-members', familyId: family.id, ids },
          `all:${family.id}`,
        );
      }
    }
    return suggestions;
  }

  for (const family of families.filter(f => matches(f, needle))) {
    push({ type: 'family', id: family.id }, family.id);
  }
  if (!needle) return suggestions;
  for (const person of persons.filter(p => matches(p, needle))) {
    const containing = families.filter(family =>
      memberIdsOf(family).includes(person.id),
    );
    if (containing.length === 0) {
      push({ type: 'no-family', personId: person.id }, `none:${person.id}`);
    }
    for (const family of containing) {
      push(
        { type: 'family-of', id: family.id, personId: person.id },
        family.id,
      );
    }
  }
  return suggestions;
}
