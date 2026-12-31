import { describe, expect, it } from 'vitest';

import { disabledModeGraphs } from './disabledList';

describe('disabledModeGraphs', () => {
  it('keeps the per-mode rules without a series', () => {
    expect(disabledModeGraphs('total')).toEqual(['LineGraph']);
    expect(disabledModeGraphs('total', '')).toEqual(['LineGraph']);
    expect(disabledModeGraphs('time', 'Payee')).toEqual([
      'AreaGraph',
      'DonutGraph',
    ]);
  });

  it('disables graphs that cannot show a series in total mode', () => {
    const disabled = disabledModeGraphs('total', 'Payee');
    expect(disabled).toEqual(
      expect.arrayContaining(['AreaGraph', 'DonutGraph', 'LineGraph']),
    );
    expect(disabled).not.toContain('StackedBarGraph');
    expect(disabled).not.toContain('BarGraph');
    expect(disabled).not.toContain('TableGraph');
  });

  it('returns nothing for an unknown mode', () => {
    expect(disabledModeGraphs('other', 'Payee')).toEqual([]);
  });
});
