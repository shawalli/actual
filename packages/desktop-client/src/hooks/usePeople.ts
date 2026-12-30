// fork: people-tags (fork-only file)
import { useMemo } from 'react';

import { normalizeHandle } from '@actual-app/core/shared/people';
import type { PersonEntity } from '@actual-app/core/types/models';
import { useQuery } from '@tanstack/react-query';
import { byLengthAsc, byStartAsc, Fzf } from 'fzf';

import { peopleQueries } from '#people/queries';

/** Every person and family, hidden ones included. */
export function usePeople() {
  return useQuery(peopleQueries.list());
}

/** People and families that aren't hidden, for pickers and autocompletes. */
export function useVisiblePeople() {
  return useQuery({
    ...peopleQueries.list(),
    select: data => data.filter(person => !person.hidden),
  });
}

/**
 * Looks people and families up by handle. Handles compare through
 * `normalizeHandle`, so `@Shawn` finds the row stored as `shawn`.
 */
export function usePeopleByHandle() {
  const { data: people = [] } = usePeople();
  return useMemo(() => {
    const byHandle = new Map<string, PersonEntity>();
    for (const person of people) {
      byHandle.set(normalizeHandle(person.handle), person);
    }
    return (handle: string) => byHandle.get(normalizeHandle(handle));
  }, [people]);
}

/**
 * People and families matching what's typed after a leading `@`, by handle,
 * first name or last name (a family's name is its last name). An empty query
 * lists everyone. Hidden rows are left out.
 */
export function useFilteredPeople(query: string, isActive = true) {
  const { data: people = [], ...rest } = useVisiblePeople();
  const data = useMemo(() => {
    if (!isActive) return [];
    if (!query) return people;
    return new Fzf(people, {
      selector: person =>
        [person.handle, person.firstName, person.lastName]
          .filter(Boolean)
          .join(' '),
      limit: 100,
      tiebreakers: [byLengthAsc, byStartAsc],
      casing: 'case-insensitive',
    })
      .find(query)
      .map(item => item.item);
  }, [isActive, query, people]);
  return { data, ...rest };
}
