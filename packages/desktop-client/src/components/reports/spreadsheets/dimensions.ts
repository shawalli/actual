import { extractTagsFromText } from '@actual-app/core/shared/tags';
import type {
  AccountEntity,
  CustomReportMatchMode,
  CustomReportPeopleScope, // fork: people-reports
  CustomReportTagScope,
  PayeeEntity,
  PersonEntity, // fork: people-reports
  TagEntity,
} from '@actual-app/core/types/models';

import type {
  QueryDataEntity,
  UncategorizedEntity,
} from '#components/reports/ReportOptions';
import { resolveTagScope } from '#components/reports/tagScope';

import { familyDimension, personDimension } from './peopleDimensions'; // fork: people-reports
import { makeTagBucket, UNTAGGED_BUCKET_ID } from './tagGroups';

/** One item a transaction row counts towards, and the share it gets. */
export type DimensionMatch = {
  item: UncategorizedEntity;
  weight: number;
};

/**
 * A way to break report rows down: by category, payee, tag, and so on. Used
 * for both the Split and the Series of a custom report.
 */
export type ReportDimension = {
  /** Items to show when "Show empty rows" is on, even without activity. */
  emptyItems: UncategorizedEntity[];
  /**
   * The items one row counts towards. The weights add up to 1. An empty list
   * leaves the row out of the report.
   */
  resolve: (row: QueryDataEntity) => DimensionMatch[];
  /** The dimension reads transaction notes, so the query has to fetch them. */
  usesNotes: boolean;
  /** For Tag: the names of the tags in scope, used for drill-down. */
  scopeTagNames?: string[];
  /**
   * Ids of the items that stand for "no match" (such as Untagged). See
   * `withoutUnmatched`.
   */
  unmatchedIds?: string[];
};

export type DimensionContext = {
  categoryList: UncategorizedEntity[];
  categoryGroup: UncategorizedEntity[];
  payees: PayeeEntity[];
  accounts: AccountEntity[];
  tags: TagEntity[];
  tagScope?: CustomReportTagScope;
  tagMatchMode?: CustomReportMatchMode;
  people?: PersonEntity[]; // fork: people-reports
  peopleScope?: CustomReportPeopleScope; // fork: people-reports
};

type DimensionFactory = (context: DimensionContext) => ReportDimension;

const dimensionFactories = new Map<string, DimensionFactory>();

/**
 * Makes a dimension available as a Split or Series, under the same key that
 * `groupBy` uses ('Category', 'Payee', ...).
 */
export function registerReportDimension(
  key: string,
  factory: DimensionFactory,
) {
  dimensionFactories.set(key, factory);
}

export function getReportDimension(
  key: string | undefined,
  context: DimensionContext,
): ReportDimension | null {
  const factory = key ? dimensionFactories.get(key) : undefined;
  return factory ? factory(context) : null;
}

export function hasReportDimension(key: string | undefined): boolean {
  return !!key && dimensionFactories.has(key);
}

/**
 * The key an item is stored under in chart rows. It matches the legend's
 * `dataKey` (see calculateLegend).
 */
export function dimensionItemKey(item: UncategorizedEntity): string {
  return item.id || item.name;
}

/**
 * The same dimension without its "no match" items. Rows that only matched
 * those are left out of the report, and a row that matched other items too
 * only counts towards those.
 */
export function withoutUnmatched(dimension: ReportDimension): ReportDimension {
  const unmatchedIds = dimension.unmatchedIds;
  if (!unmatchedIds?.length) {
    return dimension;
  }
  const isMatched = (item: UncategorizedEntity) =>
    !unmatchedIds.includes(item.id);
  return {
    ...dimension,
    emptyItems: dimension.emptyItems.filter(isMatched),
    resolve: row =>
      dimension.resolve(row).filter(match => isMatched(match.item)),
  };
}

function single(item: UncategorizedEntity | undefined): DimensionMatch[] {
  return item ? [{ item, weight: 1 }] : [];
}

/** Rows without a category on budget, as `filterHiddenItems` sorts them. */
function uncategorizedIdOf(
  row: QueryDataEntity,
): 'off_budget' | 'transfer' | 'other' {
  if (row.accountOffBudget) {
    return 'off_budget';
  }
  return row.transferAccount ? 'transfer' : 'other';
}

function isCategorized(row: QueryDataEntity) {
  return !!row.category && !row.accountOffBudget;
}

function categoryDimension({
  categoryList,
}: DimensionContext): ReportDimension {
  const byId = new Map(
    categoryList.filter(item => item.id).map(item => [item.id, item]),
  );
  const byUncategorizedId = new Map(
    categoryList
      .filter(item => item.uncategorized_id)
      .map(item => [item.uncategorized_id, item]),
  );

  return {
    emptyItems: categoryList,
    usesNotes: false,
    resolve: row =>
      single(
        isCategorized(row)
          ? byId.get(row.category ?? '')
          : byUncategorizedId.get(uncategorizedIdOf(row)),
      ),
  };
}

function groupDimension({ categoryGroup }: DimensionContext): ReportDimension {
  const byId = new Map(
    categoryGroup
      .filter(item => !item.uncategorized_id)
      .map(item => [item.id, item]),
  );
  const uncategorizedGroup = categoryGroup.find(item => item.uncategorized_id);

  return {
    emptyItems: categoryGroup,
    usesNotes: false,
    resolve: row =>
      single(
        isCategorized(row) ? byId.get(row.categoryGroup) : uncategorizedGroup,
      ),
  };
}

function payeeDimension({ payees }: DimensionContext): ReportDimension {
  const items = payees.map(payee => ({
    id: payee.id,
    name: payee.name,
    hidden: false,
  }));
  const byId = new Map(items.map(item => [item.id, item]));

  return {
    emptyItems: items,
    usesNotes: false,
    resolve: row => single(byId.get(row.payee)),
  };
}

function accountDimension({ accounts }: DimensionContext): ReportDimension {
  const items = accounts.map(account => ({
    id: account.id,
    name: account.name,
    hidden: false,
  }));
  const byId = new Map(items.map(item => [item.id, item]));

  return {
    emptyItems: items,
    usesNotes: false,
    resolve: row => single(byId.get(row.account)),
  };
}

function tagDimension({
  tags,
  tagScope,
  tagMatchMode = 'combine',
}: DimensionContext): ReportDimension {
  const scopedTags = resolveTagScope(tags, tagScope);
  const tagsByName = new Map(scopedTags.map(tag => [tag.tag, tag]));
  const untagged = makeTagBucket([]);
  const singleTagBuckets = new Map(
    scopedTags.map(tag => [tag.id, makeTagBucket([tag])]),
  );

  return {
    emptyItems: [...singleTagBuckets.values(), untagged],
    usesNotes: true,
    scopeTagNames: scopedTags.map(tag => tag.tag),
    unmatchedIds: [UNTAGGED_BUCKET_ID],
    resolve: row => {
      const matched = extractTagsFromText(row.notes ?? '')
        .map(name => tagsByName.get(name))
        .filter((tag): tag is TagEntity => tag !== undefined);

      if (matched.length === 0) {
        return single(untagged);
      }
      if (tagMatchMode === 'split') {
        return matched.map(tag => ({
          item: singleTagBuckets.get(tag.id) ?? makeTagBucket([tag]),
          weight: 1 / matched.length,
        }));
      }
      return single(makeTagBucket(matched));
    },
  };
}

registerReportDimension('Category', categoryDimension);
registerReportDimension('Group', groupDimension);
registerReportDimension('Payee', payeeDimension);
registerReportDimension('Account', accountDimension);
registerReportDimension('Tag', tagDimension);
registerReportDimension('Person', personDimension); // fork: people-reports
registerReportDimension('Family', familyDimension); // fork: people-reports
