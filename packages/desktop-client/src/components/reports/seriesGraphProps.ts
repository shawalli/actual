type SeriesGraphReport = {
  mode: string;
  groupBy: string;
  seriesBy?: string;
};

/**
 * A report with a Series (total mode only) is drawn by the time-mode graphs:
 * the Series takes the place of the group, and the group becomes the split.
 */
export function getSeriesGraphProps({
  mode,
  groupBy,
  seriesBy,
}: SeriesGraphReport) {
  const hasSeries = mode === 'total' && !!seriesBy;

  return {
    hasSeries,
    mode: hasSeries ? 'time' : mode,
    groupBy: hasSeries && seriesBy ? seriesBy : groupBy,
    splitBy: hasSeries ? groupBy : undefined,
  };
}
