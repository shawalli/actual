// fork: people-reports (fork-only file)
//
// Person and Family dimensions for custom reports, built on the people-tags
// feature. `dimensions.ts` registers them next to the stock dimensions, so
// they work as a Split or a Series. This file imports only types from there,
// which avoids an import cycle.
//
// Several people on one note share the amount evenly. A family handle counts
// as each of its members. People outside the report's scope (or hidden) keep
// their share in an "Other people" item, so the report's totals stay exact.
import {
  extractPeopleFromText,
  normalizeHandle,
} from '@actual-app/core/shared/people';
import type {
  CustomReportPeopleScope,
  PersonEntity,
} from '@actual-app/core/types/models';
import { t } from 'i18next';

import type {
  QueryDataEntity,
  UncategorizedEntity,
} from '#components/reports/ReportOptions';

import type {
  DimensionContext,
  DimensionMatch,
  ReportDimension,
} from './dimensions';

export const NO_PERSON_ID = 'people:none';
export const OTHER_PEOPLE_ID = 'people:other';
export const NO_FAMILY_ID = 'families:none';
export const OTHER_FAMILIES_ID = 'families:other';

export function normalizePeopleScope(
  scope: CustomReportPeopleScope | null | undefined,
): CustomReportPeopleScope {
  if (!scope || (scope.mode === 'selected' && scope.personIds.length === 0)) {
    return { mode: 'all' };
  }
  return scope;
}

/** The visible people or families a scope selects, in scope order. */
export function resolvePeopleScope(
  people: PersonEntity[],
  kind: PersonEntity['kind'],
  scope: CustomReportPeopleScope | undefined,
): PersonEntity[] {
  const visible = people.filter(
    person => person.kind === kind && !person.hidden,
  );
  const normalized = normalizePeopleScope(scope);
  if (normalized.mode === 'all') {
    return visible;
  }
  const byId = new Map(visible.map(person => [person.id, person]));
  return normalized.personIds
    .map(id => byId.get(id))
    .filter((person): person is PersonEntity => person !== undefined);
}

function personItem(person: PersonEntity): UncategorizedEntity {
  return { id: person.id, name: `@${person.handle}`, hidden: false };
}

function placeholder(id: string, name: string): UncategorizedEntity {
  return { id, name, hidden: false };
}

/**
 * Shares one row among `matched` (deduplicated, in mention order). Items in
 * scope get their own share. The rest are summed into `other`.
 */
function shareAmong(
  matched: PersonEntity[],
  inScope: Map<string, UncategorizedEntity>,
  none: UncategorizedEntity,
  other: UncategorizedEntity,
): DimensionMatch[] {
  if (matched.length === 0) {
    return [{ item: none, weight: 1 }];
  }
  const weight = 1 / matched.length;
  const matches: DimensionMatch[] = [];
  let otherWeight = 0;
  for (const person of matched) {
    const item = inScope.get(person.id);
    if (item) {
      matches.push({ item, weight });
    } else {
      otherWeight += weight;
    }
  }
  if (otherWeight > 0) {
    matches.push({ item: other, weight: otherWeight });
  }
  return matches;
}

function makeLookup(people: PersonEntity[]) {
  const byHandle = new Map(
    people.map(person => [normalizeHandle(person.handle), person]),
  );
  const byId = new Map(people.map(person => [person.id, person]));
  return {
    byId,
    mentioned(row: QueryDataEntity): PersonEntity[] {
      return extractPeopleFromText(row.notes ?? '')
        .map(handle => byHandle.get(normalizeHandle(handle)))
        .filter((person): person is PersonEntity => person !== undefined);
    },
  };
}

function uniqueById(people: PersonEntity[]) {
  const seen = new Set<string>();
  return people.filter(person => {
    if (seen.has(person.id)) return false;
    seen.add(person.id);
    return true;
  });
}

export function personDimension({
  people = [],
  peopleScope,
}: DimensionContext): ReportDimension {
  const lookup = makeLookup(people);
  const scoped = resolvePeopleScope(people, 'person', peopleScope);
  const inScope = new Map(
    scoped.map(person => [person.id, personItem(person)]),
  );
  const none = placeholder(NO_PERSON_ID, t('No person'));
  const other = placeholder(OTHER_PEOPLE_ID, t('Other people'));

  return {
    emptyItems: [...inScope.values(), none],
    usesNotes: true,
    unmatchedIds: [NO_PERSON_ID, OTHER_PEOPLE_ID],
    resolve: row => {
      // A family counts as each of its current members
      const matched = uniqueById(
        lookup
          .mentioned(row)
          .flatMap(person =>
            person.kind === 'family'
              ? (person.memberIds ?? [])
                  .map(id => lookup.byId.get(id))
                  .filter((member): member is PersonEntity => !!member)
              : [person],
          ),
      );
      return shareAmong(matched, inScope, none, other);
    },
  };
}

export function familyDimension({
  people = [],
  peopleScope,
}: DimensionContext): ReportDimension {
  const lookup = makeLookup(people);
  const families = people.filter(person => person.kind === 'family');
  const familiesOf = new Map<string, PersonEntity[]>();
  for (const family of families) {
    for (const memberId of family.memberIds ?? []) {
      familiesOf.set(memberId, [...(familiesOf.get(memberId) ?? []), family]);
    }
  }
  const scoped = resolvePeopleScope(people, 'family', peopleScope);
  const inScope = new Map(
    scoped.map(family => [family.id, personItem(family)]),
  );
  const none = placeholder(NO_FAMILY_ID, t('No family'));
  const other = placeholder(OTHER_FAMILIES_ID, t('Other families'));

  return {
    emptyItems: [...inScope.values(), none],
    usesNotes: true,
    unmatchedIds: [NO_FAMILY_ID, OTHER_FAMILIES_ID],
    resolve: row => {
      // Like the hasFamilies filter: a family matches its own handle or any
      // member's handle
      const matched = uniqueById(
        lookup
          .mentioned(row)
          .flatMap(person =>
            person.kind === 'family'
              ? [person]
              : (familiesOf.get(person.id) ?? []),
          ),
      );
      return shareAmong(matched, inScope, none, other);
    },
  };
}

/**
 * Splits `amount` (in cents) by `weights` so that the shares are whole cents
 * and add up to `amount` exactly (largest remainder first).
 */
export function splitAmount(amount: number, weights: number[]): number[] {
  const raw = weights.map(weight => amount * weight);
  const shares = raw.map(value => Math.trunc(value));
  let remainder = amount - shares.reduce((sum, share) => sum + share, 0);
  const step = Math.sign(remainder);
  const order = raw
    .map((value, index) => ({
      index,
      fraction: Math.abs(value - shares[index]),
    }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; remainder !== 0 && i < order.length; i++) {
    shares[order[i].index] += step;
    remainder -= step;
  }
  return shares;
}

/**
 * Person or Family as the Split of a report without a Series: each row is
 * copied once per matched item, with its share of the amount, and tagged with
 * the item in `tagBucketId`. The custom spreadsheet groups by that field, the
 * same way it does for tags.
 */
export function groupQueryDataByDimension({
  assets,
  debts,
  dimension,
  showEmpty,
}: {
  assets: QueryDataEntity[];
  debts: QueryDataEntity[];
  dimension: ReportDimension;
  showEmpty: boolean;
}): {
  assets: QueryDataEntity[];
  debts: QueryDataEntity[];
  groups: UncategorizedEntity[];
} {
  const groups = new Map<string, UncategorizedEntity>();
  if (showEmpty) {
    for (const item of dimension.emptyItems) {
      groups.set(item.id, item);
    }
  }

  function expand(rows: QueryDataEntity[]) {
    return rows.flatMap(row => {
      const matches = dimension.resolve(row);
      const amounts = splitAmount(
        row.amount,
        matches.map(match => match.weight),
      );
      return matches.map((match, index) => {
        groups.set(match.item.id, match.item);
        return { ...row, amount: amounts[index], tagBucketId: match.item.id };
      });
    });
  }

  return {
    assets: expand(assets),
    debts: expand(debts),
    groups: [...groups.values()],
  };
}

/**
 * The label of the "show unmatched" option when a Person or Family dimension
 * is involved, or null when it isn't. `keys` are the note-based dimensions
 * (Tag, Person, Family) of the report's Split and Series.
 */
export function getUnmatchedLabel(keys: string[]): string | null {
  const kinds = [...new Set(keys)];
  if (!kinds.some(key => key === 'Person' || key === 'Family')) {
    return null;
  }
  if (kinds.length > 1) {
    return t('Show unmatched rows');
  }
  return kinds[0] === 'Person'
    ? t('Show transactions without people')
    : t('Show transactions without a family');
}
