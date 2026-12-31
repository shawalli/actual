import type {
  AccountEntity,
  PayeeEntity,
  TagEntity,
} from '@actual-app/core/types/models';

import type {
  QueryDataEntity,
  UncategorizedEntity,
} from '#components/reports/ReportOptions';

import { getReportDimension, withoutUnmatched } from './dimensions';
import type { DimensionContext } from './dimensions';
import { buildSeriesData } from './series-spreadsheet';

const categoryList: UncategorizedEntity[] = [
  { id: 'lodging', name: 'Lodging', hidden: false },
  { id: 'food', name: 'Restaurants', hidden: false },
  { id: 'groceries', name: 'Groceries', hidden: false },
  { id: 'household', name: 'Household', hidden: false },
  { id: 'gifts', name: 'Gifts', hidden: false },
  { id: '', name: 'Uncategorized', hidden: false, uncategorized_id: 'other' },
  {
    id: '',
    name: 'Off budget',
    hidden: false,
    uncategorized_id: 'off_budget',
  },
  { id: '', name: 'Transfers', hidden: false, uncategorized_id: 'transfer' },
];

const categoryGroup: UncategorizedEntity[] = [
  { id: 'living', name: 'Living', hidden: false },
  { id: 'fun', name: 'Fun', hidden: false },
  {
    id: 'uncategorized',
    name: 'Uncategorized & Off budget',
    hidden: false,
    uncategorized_id: 'all',
  },
];

const groupOf: Record<string, string> = {
  lodging: 'fun',
  food: 'fun',
  groceries: 'living',
  household: 'living',
  gifts: 'fun',
};

const payees = [
  { id: 'amazon', name: 'Amazon' },
  { id: 'costco', name: 'Costco' },
] as PayeeEntity[];

const accounts = [
  { id: 'joint', name: 'Joint checking' },
  { id: 'rewards', name: 'Rewards card' },
] as AccountEntity[];

function tag(id: string, name: string): TagEntity {
  return { id, tag: name, color: null, description: null, hidden: false };
}

const tags = [
  tag('t-paris', 'paris-2026'),
  tag('t-ski', 'ski-trip'),
  tag('t-xmas', 'xmas'),
  tag('t-bday', 'bday'),
];

const context: DimensionContext = {
  categoryList,
  categoryGroup,
  payees,
  accounts,
  tags,
};

function row(
  amount: number,
  {
    category = 'groceries',
    payee = 'amazon',
    account = 'joint',
    notes = null,
  }: {
    category?: string | null;
    payee?: string;
    account?: string;
    notes?: string | null;
  } = {},
): QueryDataEntity {
  return {
    date: '2026-06-01',
    category,
    categoryHidden: false,
    categoryGroup: category ? groupOf[category] : '',
    categoryGroupHidden: false,
    account,
    accountOffBudget: false,
    payee,
    transferAccount: '',
    notes,
    amount,
  };
}

function build(
  rows: QueryDataEntity[],
  splitBy: string,
  seriesBy: string,
  {
    extra = {},
    showEmpty = false,
    balanceTypeOp = 'totalDebts',
    sortByOp = 'desc',
    showUnmatched = true,
  }: {
    extra?: Partial<DimensionContext>;
    showEmpty?: boolean;
    balanceTypeOp?: Parameters<typeof buildSeriesData>[0]['balanceTypeOp'];
    sortByOp?: Parameters<typeof buildSeriesData>[0]['sortByOp'];
    showUnmatched?: boolean;
  } = {},
) {
  const dimension = (key: string) => {
    const found = getReportDimension(key, { ...context, ...extra });
    return found && !showUnmatched ? withoutUnmatched(found) : found;
  };
  const split = dimension(splitBy);
  const series = dimension(seriesBy);
  if (!split || !series) throw new Error('unknown dimension');
  return buildSeriesData({
    assets: rows.filter(r => r.amount > 0),
    debts: rows.filter(r => r.amount < 0),
    split,
    series,
    showEmpty,
    balanceTypeOp,
    sortByOp,
    startDate: '2026-01-01',
    endDate: '2026-12-31',
  });
}

/** `{ splitName: { seriesKey: value } }` for readable assertions. */
function chart(result: ReturnType<typeof build>) {
  return Object.fromEntries(
    result.intervalData.map(entry => {
      const values = Object.fromEntries(
        result.data.map(series => [
          series.name,
          (entry as unknown as Record<string, number>)[
            series.id || series.name
          ],
        ]),
      );
      return [entry.date, values];
    }),
  );
}

describe('buildSeriesData', () => {
  it('breaks trips down by category (Split: Tag, Series: Category)', () => {
    const result = build(
      [
        row(-50000, { category: 'lodging', notes: '#ski-trip' }),
        row(-8000, { category: 'food', notes: '#ski-trip' }),
        row(-20000, { category: 'lodging', notes: '#paris-2026' }),
        row(-30000, { category: 'food', notes: 'dinner #paris-2026' }),
      ],
      'Tag',
      'Category',
      {
        extra: { tagScope: { mode: 'selected', tagIds: ['t-paris', 't-ski'] } },
      },
    );

    expect(chart(result)).toEqual({
      '#ski-trip': { Lodging: 50000, Restaurants: 8000 },
      '#paris-2026': { Lodging: 20000, Restaurants: 30000 },
    });
    expect(result.totalDebts).toBe(-108000);
    // Series items come largest first
    expect(result.data.map(series => series.name)).toEqual([
      'Lodging',
      'Restaurants',
    ]);
  });

  it('breaks stores down by category (Split: Payee, Series: Category)', () => {
    const result = build(
      [
        row(-1000, { payee: 'amazon', category: 'household' }),
        row(-2500, { payee: 'amazon', category: 'gifts' }),
        row(-9000, { payee: 'costco', category: 'groceries' }),
        row(-500, { payee: 'costco', category: 'household' }),
      ],
      'Payee',
      'Category',
    );

    expect(chart(result)).toEqual({
      Costco: { Groceries: 9000, Gifts: 0, Household: 500 },
      Amazon: { Groceries: 0, Gifts: 2500, Household: 1000 },
    });
    expect(result.intervalData.map(entry => entry.totalDebts)).toEqual([
      -9500, -3500,
    ]);
    expect(result.intervalData[0]).toMatchObject({
      splitId: 'costco',
      intervalStartDate: '2026-01-01',
      intervalEndDate: '2026-12-31',
    });
  });

  it('breaks accounts down by group (Split: Account, Series: Group)', () => {
    const result = build(
      [
        row(-4000, { account: 'rewards', category: 'groceries' }),
        row(-1000, { account: 'joint', category: 'food' }),
        row(-3000, { account: 'joint', category: 'household' }),
        row(-2000, { account: 'joint', category: null }),
      ],
      'Account',
      'Group',
    );

    expect(chart(result)).toEqual({
      'Joint checking': {
        Living: 3000,
        'Uncategorized & Off budget': 2000,
        Fun: 1000,
      },
      'Rewards card': {
        Living: 4000,
        'Uncategorized & Off budget': 0,
        Fun: 0,
      },
    });
  });

  it('combines notes with several tags by default', () => {
    const result = build(
      [row(-6000, { category: 'gifts', notes: '#xmas #bday' })],
      'Category',
      'Tag',
    );

    expect(result.data.map(series => series.name)).toEqual(['#bday + #xmas']);
    expect(result.totalDebts).toBe(-6000);
  });

  it('splits notes with several tags evenly when asked', () => {
    const result = build(
      [
        row(-6000, { category: 'gifts', notes: '#xmas #bday' }),
        row(-1000, { category: 'gifts', notes: '#xmas' }),
      ],
      'Category',
      'Tag',
      { extra: { tagMatchMode: 'split' } },
    );

    expect(chart(result)).toEqual({
      Gifts: { '#xmas': 4000, '#bday': 3000 },
    });
    expect(result.totalDebts).toBe(-7000);
  });

  it('rounds each cell once, so the totals add up', () => {
    const result = build(
      [row(-100, { category: 'gifts', notes: '#xmas #bday #ski-trip' })],
      'Category',
      'Tag',
      { extra: { tagMatchMode: 'split' } },
    );

    const cells = Object.values(chart(result).Gifts);
    expect(cells).toEqual([33, 33, 33]);
    expect(result.totalDebts).toBe(-99);
    expect(
      result.data.reduce((sum, series) => sum + series.totalDebts, 0),
    ).toBe(result.totalDebts);
  });

  it('puts rows without a matching tag in Untagged', () => {
    const result = build(
      [
        row(-1000, { category: 'gifts', notes: 'no tags here' }),
        row(-2000, { category: 'gifts', notes: '#unknown' }),
      ],
      'Category',
      'Tag',
    );

    expect(chart(result)).toEqual({ Gifts: { Untagged: 3000 } });
  });

  it('leaves Untagged out with showUnmatched: false (Series)', () => {
    const result = build(
      [
        row(-1000, { category: 'gifts', notes: '#xmas' }),
        row(-2000, { category: 'gifts', notes: 'no tags here' }),
      ],
      'Category',
      'Tag',
      { showUnmatched: false },
    );

    expect(chart(result)).toEqual({ Gifts: { '#xmas': 1000 } });
  });

  it('leaves Untagged out with showUnmatched: false (Split)', () => {
    const result = build(
      [
        row(-1000, { category: 'gifts', notes: '#xmas' }),
        row(-2000, { category: 'groceries', notes: 'no tags here' }),
      ],
      'Tag',
      'Category',
      { showUnmatched: false, showEmpty: true },
    );

    expect(Object.keys(chart(result))).not.toContain('Untagged');
    expect(chart(result)['#xmas']).toMatchObject({ Gifts: 1000, Groceries: 0 });
  });

  it('shows every item with "Show empty rows"', () => {
    const result = build(
      [row(-1000, { payee: 'amazon', account: 'joint' })],
      'Payee',
      'Account',
      { showEmpty: true },
    );

    expect(chart(result)).toEqual({
      Amazon: { 'Joint checking': 1000, 'Rewards card': 0 },
      Costco: { 'Joint checking': 0, 'Rewards card': 0 },
    });
  });

  it('keeps the dimension order for the budget sort', () => {
    const result = build(
      [
        row(-100, { category: 'household', payee: 'amazon' }),
        row(-900, { category: 'lodging', payee: 'amazon' }),
      ],
      'Category',
      'Payee',
      { sortByOp: 'budget' },
    );

    expect(result.intervalData.map(entry => entry.date)).toEqual([
      'Lodging',
      'Household',
    ]);
  });

  it('uses income for the Deposit balance type', () => {
    const result = build(
      [
        row(5000, { category: 'gifts', payee: 'amazon' }),
        row(-1000, { category: 'gifts', payee: 'amazon' }),
      ],
      'Category',
      'Payee',
      { balanceTypeOp: 'totalAssets' },
    );

    expect(chart(result)).toEqual({ Gifts: { Amazon: 5000 } });
    expect(result.totalTotals).toBe(4000);
  });

  it('nets income against spending for Net', () => {
    const result = build(
      [
        row(5000, { category: 'gifts', payee: 'amazon' }),
        row(-1000, { category: 'gifts', payee: 'amazon' }),
        row(-3000, { category: 'gifts', payee: 'costco' }),
      ],
      'Category',
      'Payee',
      { balanceTypeOp: 'totalTotals' },
    );

    expect(chart(result)).toEqual({ Gifts: { Amazon: 4000, Costco: -3000 } });
  });
});
