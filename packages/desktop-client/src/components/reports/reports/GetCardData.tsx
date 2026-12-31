import React, { useMemo } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { Trans } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import * as monthUtils from '@actual-app/core/shared/months';
import type {
  AccountEntity,
  CategoryEntity,
  CategoryGroupEntity,
  CustomReportEntity,
  PayeeEntity,
  TagEntity,
} from '@actual-app/core/types/models';
import type { SyncedPrefs } from '@actual-app/core/types/prefs';

import { ChooseGraph } from '#components/reports/ChooseGraph';
import { getLiveRange } from '#components/reports/getLiveRange';
import { LoadingIndicator } from '#components/reports/LoadingIndicator';
import { ReportOptions } from '#components/reports/ReportOptions';
import { getSeriesGraphProps } from '#components/reports/seriesGraphProps';
import { createCustomSpreadsheet } from '#components/reports/spreadsheets/custom-spreadsheet';
import { createGroupedSpreadsheet } from '#components/reports/spreadsheets/grouped-spreadsheet';
import { normalizePeopleScope } from '#components/reports/spreadsheets/peopleDimensions'; // fork: people-reports
import { createSeriesSpreadsheet } from '#components/reports/spreadsheets/series-spreadsheet';
import { normalizeTagScope } from '#components/reports/tagScope';
import { useReport } from '#components/reports/useReport';
import { useDateFormat } from '#hooks/useDateFormat';
import { usePeople } from '#hooks/usePeople'; // fork: people-reports
import { useSyncedPref } from '#hooks/useSyncedPref';

function ErrorFallback() {
  return (
    <>
      <div>
        <br />
      </div>
      <Text style={{ ...styles.mediumText, color: theme.errorText }}>
        <Trans>There was a problem loading your report</Trans>
      </Text>
    </>
  );
}

function convertFromDate(
  interval: string | undefined,
): 'dayFromDate' | 'monthFromDate' | 'quarterFromDate' | 'yearFromDate' {
  switch (interval) {
    case 'Monthly':
      return 'monthFromDate';
    case 'Quarterly':
      return 'quarterFromDate';
    case 'Yearly':
      return 'yearFromDate';
    default:
      return 'dayFromDate';
  }
}

function convertRangeInclusive(
  interval: string | undefined,
):
  | 'dayRangeInclusive'
  | 'rangeInclusive'
  | 'quarterRangeInclusive'
  | 'yearRangeInclusive' {
  switch (interval) {
    case 'Monthly':
      return 'rangeInclusive';
    case 'Quarterly':
      return 'quarterRangeInclusive';
    case 'Yearly':
      return 'yearRangeInclusive';
    default:
      return 'dayRangeInclusive';
  }
}

export function GetCardData({
  report,
  payees,
  accounts,
  categories,
  tags,
  earliestTransaction,
  latestTransaction,
  firstDayOfWeekIdx,
  showTooltip,
}: {
  report: CustomReportEntity;
  payees: PayeeEntity[];
  accounts: AccountEntity[];
  categories: { list: CategoryEntity[]; grouped: CategoryGroupEntity[] };
  tags: TagEntity[];
  earliestTransaction: string;
  latestTransaction: string;
  firstDayOfWeekIdx?: SyncedPrefs['firstDayOfWeekIdx'];
  showTooltip?: boolean;
}) {
  const { isNarrowWidth } = useResponsive();
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const { data: people = [] } = usePeople(); // fork: people-reports

  let startDate = report.startDate;
  let endDate = report.endDate;

  if (!report.isDateStatic) {
    const [dateStart, dateEnd] = getLiveRange(
      report.dateRange,
      earliestTransaction,
      latestTransaction,
      report.includeCurrentInterval,
      firstDayOfWeekIdx,
    );
    startDate = dateStart || report.startDate;
    endDate = dateEnd || report.endDate;
  }

  const {
    hasSeries,
    mode: graphMode,
    groupBy: graphGroupBy,
    splitBy,
  } = getSeriesGraphProps(report);

  const fromDate = convertFromDate(report.interval);
  const rangeInclusive = convertRangeInclusive(report.interval);

  let intervalDateStart;
  let intervalDateEnd;
  let intervals;
  if (report.interval === 'Weekly') {
    intervalDateStart = monthUtils.weekFromDate(startDate, firstDayOfWeekIdx);
    intervalDateEnd = monthUtils.weekFromDate(endDate, firstDayOfWeekIdx);
    intervals = monthUtils.weekRangeInclusive(
      intervalDateStart,
      intervalDateEnd,
      firstDayOfWeekIdx,
    );
  } else {
    intervalDateStart = monthUtils[fromDate](startDate);
    intervalDateEnd = monthUtils[fromDate](endDate);
    intervals = monthUtils[rangeInclusive](intervalDateStart, intervalDateEnd);
  }

  const getGroupData = useMemo(() => {
    return createGroupedSpreadsheet({
      startDate,
      endDate,
      interval: report.interval,
      categories,
      budgetType,
      conditions: report.conditions ?? [],
      conditionsOp: report.conditionsOp,
      showEmpty: report.showEmpty,
      showOffBudget: report.showOffBudget,
      showHiddenCategories: report.showHiddenCategories,
      showUncategorized: report.showUncategorized,
      trimIntervals: report.trimIntervals,
      balanceTypeOp: ReportOptions.balanceTypeMap.get(report.balanceType),
      firstDayOfWeekIdx,
      sortByOp: report.sortBy,
    });
  }, [report, categories, startDate, endDate, firstDayOfWeekIdx, budgetType]);
  const getGraphData = useMemo(() => {
    const props = {
      startDate,
      endDate,
      interval: report.interval,
      categories,
      budgetType,
      conditions: report.conditions ?? [],
      conditionsOp: report.conditionsOp,
      showEmpty: report.showEmpty,
      showOffBudget: report.showOffBudget,
      showHiddenCategories: report.showHiddenCategories,
      showUncategorized: report.showUncategorized,
      groupBy: report.groupBy,
      balanceTypeOp: ReportOptions.balanceTypeMap.get(report.balanceType),
      payees,
      accounts,
      tags,
      tagScope: report.tagScope,
      people, // fork: people-reports
      peopleScope: normalizePeopleScope(report.peopleScope), // fork: people-reports
      showUnmatched: report.showUnmatched ?? true,
      graphType: report.graphType,
      sortByOp: report.sortBy,
    };

    if (hasSeries && report.seriesBy) {
      return createSeriesSpreadsheet({
        ...props,
        seriesBy: report.seriesBy,
        seriesTagScope: normalizeTagScope(report.seriesTagScope),
        seriesPeopleScope: normalizePeopleScope(report.seriesPeopleScope), // fork: people-reports
        tagMatchMode: report.tagMatchMode ?? 'combine',
      });
    }

    return createCustomSpreadsheet({
      ...props,
      trimIntervals: report.trimIntervals,
      firstDayOfWeekIdx,
      dateFormat,
    });
  }, [
    report,
    hasSeries,
    categories,
    payees,
    accounts,
    tags,
    people, // fork: people-reports
    startDate,
    endDate,
    firstDayOfWeekIdx,
    budgetType,
    // Load-bearing: without this the card keeps its old interval labels after
    // the date format preference changes, until something else invalidates it.
    dateFormat,
  ]);
  const graphData = useReport('default' + report.name, getGraphData);
  const groupedData = useReport('grouped' + report.name, getGroupData);

  // A series breaks each bar down, so the category groups don't apply
  const data = hasSeries
    ? graphData && { ...graphData, groupedData: null }
    : graphData && groupedData
      ? { ...graphData, groupedData }
      : graphData;

  return data?.data ? (
    <ErrorBoundary FallbackComponent={ErrorFallback}>
      <ChooseGraph
        data={data}
        mode={graphMode}
        graphType={report.graphType}
        balanceType={report.balanceType}
        groupBy={graphGroupBy}
        splitBy={splitBy}
        interval={report.interval}
        compact
        style={{ height: 'auto', flex: 1 }}
        intervalsCount={data.filteredIntervalCount ?? intervals.length}
        showTrendLines={report.showTrendLines}
        showTooltip={!isNarrowWidth && showTooltip}
      />
    </ErrorBoundary>
  ) : (
    <LoadingIndicator />
  );
}
