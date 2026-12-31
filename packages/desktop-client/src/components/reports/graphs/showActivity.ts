import type { NavigateFunction } from 'react-router';

import * as monthUtils from '@actual-app/core/shared/months';
import { makeExactTagSetQueryFilter } from '@actual-app/core/shared/tags';
import type {
  AccountEntity,
  balanceTypeOpType,
  CategoryEntity,
  CategoryGroupEntity,
  RuleConditionEntity,
} from '@actual-app/core/types/models';
import { t } from 'i18next';

import { ReportOptions } from '#components/reports/ReportOptions';

type DrilldownTarget = {
  field?: string; // 'group' becomes a category_group filter
  id?: string | string[]; // supports array for oneOf
  uncategorizedId?: 'off_budget' | 'transfer' | 'other' | 'all';
  bucketTagNames?: string[];
  scopeTagNames?: string[];
};

/**
 * Builds the filter for one dimension item (a category, a tag bucket, ...),
 * or a falsy value when the item can't be filtered on.
 */
export function makeDrilldownFilter({
  field,
  id,
  uncategorizedId,
  bucketTagNames,
  scopeTagNames = [],
}: DrilldownTarget) {
  switch (field) {
    case 'tag':
      if (bucketTagNames) {
        return {
          field: 'notes',
          op: 'hasTags',
          value: bucketTagNames.map(tag => `#${tag}`).join(' '),
          type: 'string',
          customName:
            bucketTagNames.length === 0
              ? t('Tag: Untagged')
              : t('Tag: {{tags}}', {
                  tags: bucketTagNames.map(tag => `#${tag}`).join(' + '),
                }),
          queryFilter: makeExactTagSetQueryFilter(
            bucketTagNames,
            scopeTagNames,
          ),
        };
      }
      break;
    // fork: people-reports
    case 'person':
    case 'family': {
      // The placeholder buckets (no person, other people, ...) have no filter
      if (
        typeof id !== 'string' ||
        /^(people|families):(none|other)$/.test(id)
      ) {
        return undefined;
      }
      return {
        field: 'notes',
        op: field === 'family' ? 'hasFamilies' : 'hasPeople',
        value: [id],
        type: 'string',
      };
    }
    case 'category':
      if (uncategorizedId === 'transfer') {
        return {
          field: 'transfer',
          op: 'is',
          value: true,
          type: 'boolean',
        };
      }
      break;
    case 'group':
      return (
        !uncategorizedId &&
        id && {
          field: 'category_group',
          op: 'is',
          value: id,
          type: 'id',
        }
      );
    default:
      break;
  }

  return (
    id && {
      field,
      op: Array.isArray(id) ? 'oneOf' : 'is',
      value: id,
      type: 'id',
    }
  );
}

type showActivityProps = {
  navigate: NavigateFunction;
  categories: { list: CategoryEntity[]; grouped: CategoryGroupEntity[] };
  accounts: AccountEntity[];
  balanceTypeOp: balanceTypeOpType;
  filters: RuleConditionEntity[];
  showHiddenCategories: boolean;
  showOffBudget: boolean;
  type: string;
  startDate: string;
  endDate?: string;
  interval?: string;
  /** A second dimension item to filter on, for reports with a Series. */
  split?: DrilldownTarget;
} & DrilldownTarget;

export function showActivity({
  navigate,
  categories,
  accounts,
  balanceTypeOp,
  filters,
  showHiddenCategories,
  showOffBudget,
  type,
  startDate,
  endDate,
  field,
  id,
  uncategorizedId,
  interval = 'Day',
  bucketTagNames,
  scopeTagNames,
  split,
}: showActivityProps) {
  const isOutFlow =
    balanceTypeOp === 'totalDebts' || type === 'debts' ? true : false;
  const hiddenCategories = categories.list.filter(f => f.hidden).map(e => e.id);
  const offBudgetAccounts = accounts.filter(f => f.offbudget).map(e => e.id);
  const fromDate =
    interval === 'Weekly'
      ? 'dayFromDate'
      : (((ReportOptions.intervalMap.get(interval) || 'Day').toLowerCase() +
          'FromDate') as
          | 'dayFromDate'
          | 'monthFromDate'
          | 'quarterFromDate'
          | 'yearFromDate');
  // Weeks and quarters have no single date value to match, so they are
  // filtered as a start-to-end date range instead.
  const isDateOp =
    interval === 'Weekly' || interval === 'Quarterly' || type !== 'time';
  const drilldownFilter = makeDrilldownFilter({
    field,
    id,
    uncategorizedId,
    bucketTagNames,
    scopeTagNames,
  });
  const splitFilter = split && makeDrilldownFilter(split);

  const filterConditions = [
    ...filters,
    drilldownFilter,
    splitFilter,
    {
      field: 'date',
      op: isDateOp ? 'gte' : 'is',
      // Interval start dates may be month or year keys (e.g. '2026-06'),
      // so normalise them to a full day for range filters
      value: isDateOp
        ? monthUtils.dayFromDate(startDate)
        : monthUtils[fromDate](startDate),
      type: 'date',
    },
    isDateOp && {
      field: 'date',
      op: 'lte',
      value: endDate,
      options: { date: true },
    },
    !(
      ['netAssets', 'netDebts'].includes(balanceTypeOp) ||
      (['totalTotals', 'totalBudgeted'].includes(balanceTypeOp) &&
        (type === 'totals' || type === 'time'))
    ) && {
      field: 'amount',
      op: 'gte',
      value: 0,
      options: {
        type: 'number',
        inflow: !isOutFlow,
        outflow: isOutFlow,
      },
    },
    hiddenCategories.length > 0 &&
      !showHiddenCategories && {
        field: 'category',
        op: 'notOneOf',
        value: hiddenCategories,
        type: 'id',
      },
    offBudgetAccounts.length > 0 &&
      !showOffBudget && {
        field: 'account',
        op: 'notOneOf',
        value: offBudgetAccounts,
        type: 'id',
      },
  ].filter(f => f);

  void navigate(balanceTypeOp === 'totalBudgeted' ? '/budget' : '/accounts', {
    state:
      balanceTypeOp === 'totalBudgeted'
        ? { goBack: true }
        : { goBack: true, filterConditions },
  });
}
