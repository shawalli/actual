import { send } from '@actual-app/core/platform/client/connection';
import type {
  balanceTypeOpType,
  CustomReportMatchMode,
  CustomReportPeopleScope, // fork: people-reports
  CustomReportTagScope,
  DataEntity,
  GroupedEntity,
  IntervalEntity,
} from '@actual-app/core/types/models';

import type {
  QueryDataEntity,
  UncategorizedEntity,
} from '#components/reports/ReportOptions';
import type { useSpreadsheet } from '#hooks/useSpreadsheet';

import { calculateLegend } from './calculateLegend';
import type { createCustomSpreadsheetProps } from './custom-spreadsheet';
import {
  dimensionItemKey,
  getReportDimension,
  withoutUnmatched,
} from './dimensions';
import type { DimensionContext, ReportDimension } from './dimensions';
import { fetchSpreadsheetQueryData } from './fetchSpreadsheetQueryData';
import { filterEmptyRows } from './filterEmptyRows';
import { filterReportTransactions } from './filterHiddenItems';
import { reportCategoryLists } from './reportCategoryLists';
import { sortData } from './sortData';

export type createSeriesSpreadsheetProps = Omit<
  createCustomSpreadsheetProps,
  'interval' | 'trimIntervals' | 'firstDayOfWeekIdx' | 'dateFormat'
> & {
  /** The Split dimension: one bar (or table column) per item. */
  groupBy: string;
  /** The Series dimension: each bar is broken down by its items. */
  seriesBy: string;
  seriesTagScope?: CustomReportTagScope;
  tagMatchMode?: CustomReportMatchMode;
  seriesPeopleScope?: CustomReportPeopleScope; // fork: people-reports
  /** Only used to fetch budgeted amounts, which are stored per month. */
  interval?: string;
};

type Totals = {
  totalAssets: number;
  totalDebts: number;
  netAssets: number;
  netDebts: number;
  totalTotals: number;
  totalBudgeted: number;
};

type Cell = { assets: number; debts: number };

/**
 * A total-mode custom report broken down by two dimensions: the Split
 * (x-axis) and the Series (the stacked or grouped bars within each Split
 * item).
 *
 * The result has the same shape as a time-mode report, with the Split items
 * in place of the intervals: `intervalData` has one row per Split item and
 * one key per Series item, and `data`/`legend` list the Series items. That
 * lets the stacked bar graph and the data table render it as they are.
 */
export function createSeriesSpreadsheet({
  startDate,
  endDate,
  interval = 'Monthly',
  categories,
  budgetType = 'envelope',
  conditions = [],
  conditionsOp,
  showEmpty,
  showOffBudget,
  showHiddenCategories,
  showUncategorized,
  groupBy,
  seriesBy,
  balanceTypeOp = 'totalDebts',
  sortByOp = 'desc',
  payees = [],
  accounts = [],
  tags = [],
  tagScope,
  seriesTagScope,
  tagMatchMode,
  showUnmatched = true,
  people, // fork: people-reports
  peopleScope, // fork: people-reports
  seriesPeopleScope, // fork: people-reports
  graphType,
}: createSeriesSpreadsheetProps) {
  const [categoryList, categoryGroup] = reportCategoryLists({
    categories,
    conditions,
    conditionsOp,
    showOffBudget,
    showHiddenCategories,
    showUncategorized,
  });
  const context: DimensionContext = {
    categoryList,
    categoryGroup,
    payees,
    accounts,
    tags,
    tagMatchMode,
    people, // fork: people-reports
  };
  const visible = (dimension: ReportDimension | null) =>
    dimension && !showUnmatched ? withoutUnmatched(dimension) : dimension;
  const split = visible(
    getReportDimension(groupBy, {
      ...context,
      tagScope,
      peopleScope, // fork: people-reports
    }),
  );
  const series = visible(
    getReportDimension(seriesBy, {
      ...context,
      tagScope: seriesTagScope,
      peopleScope: seriesPeopleScope, // fork: people-reports
    }),
  );

  return async (
    spreadsheet: ReturnType<typeof useSpreadsheet>,
    setData: (data: DataEntity & { filteredIntervalCount?: number }) => void,
  ) => {
    const emptyData: DataEntity = {
      data: [],
      intervalData: [],
      legend: [],
      startDate,
      endDate,
      totalAssets: 0,
      totalDebts: 0,
      netAssets: 0,
      netDebts: 0,
      totalTotals: 0,
      totalBudgeted: 0,
      splitBy: groupBy,
    };

    if (!split || !series || groupBy === seriesBy) {
      setData(emptyData);
      return;
    }

    const transactionConditions = conditions.filter(cond => !cond.customName);
    const { filters } = await send('make-filters-from-conditions', {
      conditions: transactionConditions,
    });
    const conditionsOpKey = conditionsOp === 'or' ? '$or' : '$and';

    const { assets, debts } = await fetchSpreadsheetQueryData({
      balanceTypeOp,
      startDate,
      endDate,
      // The report covers the whole range at once, so transactions are
      // fetched by day to match the start and end dates exactly.
      interval: balanceTypeOp === 'totalBudgeted' ? interval : 'Daily',
      categories: categories.list,
      categoryGroups: categories.grouped,
      conditions,
      conditionsOp,
      conditionsOpKey,
      filters,
      budgetType,
      groupBy,
      includeNotes: split.usesNotes || series.usesNotes,
    });

    const result = buildSeriesData({
      assets: filterReportTransactions(
        assets,
        showOffBudget,
        showHiddenCategories,
        showUncategorized,
      ),
      debts: filterReportTransactions(
        debts,
        showOffBudget,
        showHiddenCategories,
        showUncategorized,
      ),
      split,
      series,
      showEmpty,
      balanceTypeOp,
      sortByOp,
      startDate,
      endDate,
    });

    setData({
      ...result,
      legend: calculateLegend(
        result.intervalData,
        result.data,
        seriesBy,
        graphType,
        balanceTypeOp,
      ),
      startDate,
      endDate,
      scopeTagNames: series.scopeTagNames,
      splitScopeTagNames: split.scopeTagNames,
      splitBy: groupBy,
    });
  };
}

/**
 * The pure part of `createSeriesSpreadsheet`, exported for tests. The rows
 * must already be filtered for hidden, off-budget and uncategorized items.
 */
export function buildSeriesData({
  assets,
  debts,
  split,
  series,
  showEmpty,
  balanceTypeOp,
  sortByOp,
  startDate,
  endDate,
}: {
  assets: QueryDataEntity[];
  debts: QueryDataEntity[];
  split: ReportDimension;
  series: ReportDimension;
  showEmpty: boolean;
  balanceTypeOp: balanceTypeOpType;
  sortByOp: createSeriesSpreadsheetProps['sortByOp'];
  startDate: string;
  endDate: string;
}): Required<Pick<DataEntity, 'data' | 'intervalData'>> & Totals {
  const splitItems = new Map<string, UncategorizedEntity>();
  const seriesItems = new Map<string, UncategorizedEntity>();
  // split key -> series key -> amounts
  const cells = new Map<string, Map<string, Cell>>();

  if (showEmpty) {
    for (const item of split.emptyItems) {
      splitItems.set(dimensionItemKey(item), item);
    }
    for (const item of series.emptyItems) {
      seriesItems.set(dimensionItemKey(item), item);
    }
  }

  function addRows(rows: QueryDataEntity[], side: keyof Cell) {
    for (const row of rows) {
      const splitMatches = split.resolve(row);
      if (splitMatches.length === 0) continue;
      const seriesMatches = series.resolve(row);
      if (seriesMatches.length === 0) continue;

      for (const splitMatch of splitMatches) {
        const splitKey = dimensionItemKey(splitMatch.item);
        splitItems.set(splitKey, splitMatch.item);
        let rowCells = cells.get(splitKey);
        if (!rowCells) {
          rowCells = new Map();
          cells.set(splitKey, rowCells);
        }

        for (const seriesMatch of seriesMatches) {
          const seriesKey = dimensionItemKey(seriesMatch.item);
          seriesItems.set(seriesKey, seriesMatch.item);
          const cell = rowCells.get(seriesKey) ?? { assets: 0, debts: 0 };
          cell[side] += row.amount * splitMatch.weight * seriesMatch.weight;
          rowCells.set(seriesKey, cell);
        }
      }
    }
  }

  addRows(assets, 'assets');
  addRows(debts, 'debts');

  // Splitting an amount evenly leaves fractions of a cent, so each cell is
  // rounded once. Every total below is a sum of rounded cells, which keeps the
  // bars, the table and the summary consistent with each other.
  for (const rowCells of cells.values()) {
    for (const cell of rowCells.values()) {
      cell.assets = Math.round(cell.assets);
      cell.debts = Math.round(cell.debts);
    }
  }

  function cellFor(splitKey: string, seriesKey: string): Cell {
    return cells.get(splitKey)?.get(seriesKey) ?? { assets: 0, debts: 0 };
  }

  const keepRow = (row: GroupedEntity) =>
    filterEmptyRows({ showEmpty, data: row, balanceTypeOp });
  const sorter = sortData({ balanceTypeOp, sortByOp });
  // Rows start in the dimension's own order (budget order for categories),
  // which a stable sort keeps for ties and for the 'budget' sort. Items the
  // dimension doesn't list up front (tag combinations) go last, by name.
  const byDimensionOrder = (dimension: ReportDimension) => {
    const order = new Map(
      dimension.emptyItems.map((item, index) => [
        dimensionItemKey(item),
        index,
      ]),
    );
    return (a: UncategorizedEntity, b: UncategorizedEntity) =>
      (order.get(dimensionItemKey(a)) ?? Infinity) -
        (order.get(dimensionItemKey(b)) ?? Infinity) ||
      a.name.localeCompare(b.name);
  };
  const splitOrder = byDimensionOrder(split);
  const seriesOrder = byDimensionOrder(series);
  const seriesKeys = [...seriesItems.keys()];

  // Split items, sorted like the rows of a total-mode report
  const splitRows = [...splitItems.entries()]
    .sort(([, a], [, b]) => splitOrder(a, b))
    .map(([splitKey, item]) => {
      let cellAssets = 0;
      let cellDebts = 0;
      for (const seriesKey of seriesKeys) {
        const cell = cellFor(splitKey, seriesKey);
        cellAssets += cell.assets;
        cellDebts += cell.debts;
      }
      return {
        key: splitKey,
        item,
        grouped: toGroupedEntity(item, cellAssets, cellDebts, []),
      };
    })
    .filter(row => keepRow(row.grouped))
    .sort((a, b) => sorter(a.grouped, b.grouped));

  function splitInterval(
    splitRow: (typeof splitRows)[number],
    totals: Totals,
  ): IntervalEntity {
    return {
      date: splitRow.item.name,
      ...totals,
      intervalStartDate: startDate,
      intervalEndDate: endDate,
      splitId: splitRow.item.id,
      splitUncategorizedId: splitRow.item.uncategorized_id,
      splitBucketTagNames: splitRow.item.bucketTagNames,
    };
  }

  // Series items, each with one entry per Split item
  const seriesRows: GroupedEntity[] = [...seriesItems.entries()]
    .sort(([, a], [, b]) => seriesOrder(a, b))
    .map(([seriesKey, item]) => {
      let seriesAssets = 0;
      let seriesDebts = 0;
      const intervalData = splitRows.map(splitRow => {
        const cell = cellFor(splitRow.key, seriesKey);
        seriesAssets += cell.assets;
        seriesDebts += cell.debts;
        return splitInterval(splitRow, totalsOf(cell.assets, cell.debts));
      });
      return toGroupedEntity(item, seriesAssets, seriesDebts, intervalData);
    })
    .filter(keepRow)
    .sort(sorter);

  // One chart row per Split item, with a stacked value per Series item
  const intervalData: IntervalEntity[] = splitRows.map((splitRow, index) => {
    const stacked: Record<string, number> = {};
    for (const seriesRow of seriesRows) {
      const entry = seriesRow.intervalData[index];
      stacked[seriesRow.id || seriesRow.name] = stackAmount(
        balanceTypeOp,
        entry.totalAssets,
        entry.totalDebts,
      );
    }
    return {
      ...stacked,
      ...splitInterval(
        splitRow,
        totalsOf(splitRow.grouped.totalAssets, splitRow.grouped.totalDebts),
      ),
    };
  });

  let totalAssets = 0;
  let totalDebts = 0;
  for (const seriesRow of seriesRows) {
    totalAssets += seriesRow.totalAssets;
    totalDebts += seriesRow.totalDebts;
  }

  return {
    data: seriesRows,
    intervalData,
    ...totalsOf(totalAssets, totalDebts),
  };
}

function totalsOf(assets: number, debts: number): Totals {
  const total = assets + debts;
  return {
    totalAssets: assets,
    totalDebts: debts,
    netAssets: total > 0 ? total : 0,
    netDebts: total < 0 ? total : 0,
    totalTotals: total,
    totalBudgeted: total,
  };
}

function toGroupedEntity(
  item: UncategorizedEntity,
  assets: number,
  debts: number,
  intervalData: IntervalEntity[],
): GroupedEntity {
  return {
    id: item.id || '',
    name: item.name,
    uncategorizedId: item.uncategorized_id,
    bucketTagNames: item.bucketTagNames,
    ...totalsOf(assets, debts),
    intervalData,
  };
}

/** The bar height for one cell, as custom-spreadsheet computes it. */
function stackAmount(
  balanceTypeOp: balanceTypeOpType,
  assets: number,
  debts: number,
) {
  const net = assets + debts;
  switch (balanceTypeOp) {
    case 'totalAssets':
      return assets;
    case 'totalDebts':
      return Math.abs(debts);
    case 'netAssets':
      return net > 0 ? net : 0;
    case 'netDebts':
      return net < 0 ? Math.abs(net) : 0;
    default:
      return net;
  }
}
