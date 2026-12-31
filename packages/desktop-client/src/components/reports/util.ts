// @ts-strict-ignore
import type { Query } from '@actual-app/core/shared/query';
import type {
  AccountEntity,
  CategoryEntity,
  CustomReportPeopleScope, // fork: people-reports
  CustomReportTagScope,
  PayeeEntity,
  PersonEntity, // fork: people-reports
  RuleConditionEntity,
  TagEntity,
} from '@actual-app/core/types/models';

import { aqlQuery } from '#queries/aqlQuery';

export function fromDateRepr(date: string): string {
  return date.slice(0, 7);
}

export async function runAll(
  queries: Query[],
  cb: (data) => void,
): Promise<void> {
  const data = await Promise.all(
    queries.map(q => {
      return aqlQuery(q).then(({ data }) => data);
    }),
  );
  cb(data);
}

export function indexCashFlow<
  T extends { date: string; isTransfer: boolean; amount: number },
>(data: T[]): Record<string, Record<'true' | 'false', number>> {
  const results: Record<string, Record<'true' | 'false', number>> = {};
  data.forEach(item => {
    const findExisting = results?.[item.date]?.[String(item.isTransfer)] ?? 0;
    const result = { [String(item.isTransfer)]: item.amount + findExisting };
    results[item.date] = { ...results[item.date], ...result };
  });
  return results;
}

/**
 * Checks if the given conditions have issues
 * (i.e. a non-existing category/payee/account/tag being used).
 */

export function calculateHasWarning(
  conditions: RuleConditionEntity[],
  {
    categories,
    accounts,
    payees,
    tags = [],
    people = [], // fork: people-reports
    tagScope,
    seriesTagScope,
    peopleScope, // fork: people-reports
    seriesPeopleScope, // fork: people-reports
  }: {
    categories: CategoryEntity[];
    accounts: AccountEntity[];
    payees: PayeeEntity[];
    tags?: TagEntity[];
    tagScope?: CustomReportTagScope;
    seriesTagScope?: CustomReportTagScope;
    people?: PersonEntity[]; // fork: people-reports
    peopleScope?: CustomReportPeopleScope; // fork: people-reports
    seriesPeopleScope?: CustomReportPeopleScope; // fork: people-reports
  },
) {
  const categoryIds = new Set(categories.map(({ id }) => id));
  const payeeIds = new Set(payees.map(({ id }) => id));
  const accountIds = new Set(accounts.map(({ id }) => id));
  const tagIds = new Set(tags.filter(tag => !tag.hidden).map(({ id }) => id));

  for (const scope of [tagScope, seriesTagScope]) {
    if (
      scope?.mode === 'selected' &&
      scope.tagIds.some(id => !tagIds.has(id))
    ) {
      return true;
    }
  }

  // fork: people-reports
  // A scoped person or family that no longer exists
  const personIds = new Set(
    people.filter(person => !person.hidden).map(({ id }) => id),
  );
  for (const scope of [peopleScope, seriesPeopleScope]) {
    if (
      scope?.mode === 'selected' &&
      scope.personIds.some(id => !personIds.has(id))
    ) {
      return true;
    }
  }

  if (!conditions) {
    return false;
  }

  for (const cond of conditions) {
    const { field, value, op } = cond;
    const isMultiCondition = Array.isArray(value);
    const isSupportedSingleCondition = ['is', 'isNot'].includes(op);

    // Regex and other more complicated operations are not supported
    if (!isSupportedSingleCondition && !isMultiCondition) {
      continue;
    }

    // Empty value.. we can skip
    if (!isMultiCondition && !value) {
      continue;
    }

    switch (field) {
      case 'account':
        if (isMultiCondition) {
          if (value.find(val => !accountIds.has(val))) {
            return true;
          }
          break;
        }

        if (!accountIds.has(value)) {
          return true;
        }
        break;
      case 'payee':
        if (isMultiCondition) {
          if (value.find(val => !payeeIds.has(val))) {
            return true;
          }
          break;
        }

        if (!payeeIds.has(value)) {
          return true;
        }
        break;
      case 'category':
        if (isMultiCondition) {
          if (value.find(val => !categoryIds.has(val))) {
            return true;
          }
          break;
        }

        if (!categoryIds.has(value)) {
          return true;
        }
        break;
      default:
        break;
    }
  }
  return false;
}
