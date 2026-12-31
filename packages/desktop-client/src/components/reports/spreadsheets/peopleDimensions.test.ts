// fork: people-reports (fork-only file)
import type { PersonEntity, TagEntity } from '@actual-app/core/types/models';

import type { QueryDataEntity } from '#components/reports/ReportOptions';

import { getReportDimension, withoutUnmatched } from './dimensions';
import type { DimensionContext } from './dimensions';
import {
  familyDimension,
  getUnmatchedLabel,
  NO_FAMILY_ID,
  NO_PERSON_ID,
  OTHER_PEOPLE_ID,
  personDimension,
} from './peopleDimensions';
import { buildSeriesData } from './series-spreadsheet';

function person(id: string, handle: string, extra: Partial<PersonEntity> = {}) {
  return { id, kind: 'person', handle, ...extra } satisfies PersonEntity;
}

function family(id: string, handle: string, memberIds: string[]) {
  return { id, kind: 'family', handle, memberIds } satisfies PersonEntity;
}

const people: PersonEntity[] = [
  person('alice', 'alice'),
  person('bob', 'Bob'),
  person('carol', 'carol'),
  person('jane', 'jane'),
  person('joe', 'joe'),
  person('dave', 'dave', { hidden: true }),
  family('smiths', 'smiths', ['jane', 'joe']),
  family('does', 'does', ['jane', 'carol']),
];

function tag(id: string, name: string): TagEntity {
  return { id, tag: name, hidden: false };
}

const context: DimensionContext = {
  categoryList: [{ id: 'gifts', name: 'Gifts', hidden: false }],
  categoryGroup: [],
  payees: [],
  accounts: [],
  tags: [
    tag('t-xmas', 'xmas'),
    tag('t-easter', 'easter'),
    tag('t-bday', 'bday'),
  ],
  people,
};

function row(amount: number, notes: string | null): QueryDataEntity {
  return {
    date: '2026-06-01',
    category: 'gifts',
    categoryHidden: false,
    categoryGroup: 'fun',
    categoryGroupHidden: false,
    account: 'joint',
    accountOffBudget: false,
    payee: 'store',
    transferAccount: '',
    notes,
    amount,
  };
}

function shares(
  dimension: ReturnType<typeof personDimension>,
  notes: string | null,
) {
  return Object.fromEntries(
    dimension
      .resolve(row(-6000, notes))
      .map(match => [match.item.id, match.weight]),
  );
}

describe('personDimension', () => {
  const dimension = personDimension(context);

  it('gives the whole amount to a single person', () => {
    expect(shares(dimension, 'gift for @alice')).toEqual({ alice: 1 });
  });

  it('matches handles case-insensitively', () => {
    expect(shares(dimension, '@bob and @ALICE')).toEqual({
      bob: 0.5,
      alice: 0.5,
    });
  });

  it('expands a family into its members and splits evenly', () => {
    expect(shares(dimension, '#xmas @smiths @carol')).toEqual({
      jane: 1 / 3,
      joe: 1 / 3,
      carol: 1 / 3,
    });
  });

  it('counts a person once when they are also in a mentioned family', () => {
    expect(shares(dimension, '@smiths @jane')).toEqual({
      jane: 0.5,
      joe: 0.5,
    });
  });

  it('puts notes without people in "No person"', () => {
    expect(shares(dimension, 'just #xmas')).toEqual({ [NO_PERSON_ID]: 1 });
    expect(shares(dimension, null)).toEqual({ [NO_PERSON_ID]: 1 });
    expect(shares(dimension, 'me@example.com @stranger')).toEqual({
      [NO_PERSON_ID]: 1,
    });
  });

  it('keeps the share of hidden and out-of-scope people in "Other people"', () => {
    const scoped = personDimension({
      ...context,
      peopleScope: { mode: 'selected', personIds: ['alice', 'bob'] },
    });
    expect(shares(scoped, '@alice @carol @dave')).toEqual({
      alice: 1 / 3,
      [OTHER_PEOPLE_ID]: 2 / 3,
    });
    expect(scoped.emptyItems.map(item => item.name)).toEqual([
      '@alice',
      '@Bob',
      'No person',
    ]);
  });

  it('leaves hidden people out of the "all" scope', () => {
    expect(dimension.emptyItems.map(item => item.id)).not.toContain('dave');
    expect(shares(dimension, '@dave')).toEqual({ [OTHER_PEOPLE_ID]: 1 });
  });
});

describe('familyDimension', () => {
  const dimension = familyDimension(context);

  it('matches a family handle', () => {
    expect(shares(dimension, '@smiths')).toEqual({ smiths: 1 });
  });

  it("matches a member's handle, split across their families", () => {
    expect(shares(dimension, '@jane')).toEqual({ smiths: 0.5, does: 0.5 });
    expect(shares(dimension, '@joe @carol')).toEqual({
      smiths: 0.5,
      does: 0.5,
    });
  });

  it('puts people without a family in "No family"', () => {
    expect(shares(dimension, '@alice')).toEqual({ [NO_FAMILY_ID]: 1 });
  });
});

describe('withoutUnmatched for people', () => {
  it('drops "No person" and "Other people"', () => {
    const scoped = withoutUnmatched(
      personDimension({
        ...context,
        peopleScope: { mode: 'selected', personIds: ['alice', 'bob'] },
      }),
    );
    expect(shares(scoped, 'no people')).toEqual({});
    expect(shares(scoped, '@carol')).toEqual({});
    // A shared note only counts the share of the people in scope
    expect(shares(scoped, '@alice @carol')).toEqual({ alice: 0.5 });
    expect(scoped.emptyItems.map(item => item.id)).toEqual(['alice', 'bob']);
  });

  it('drops "No family" and "Other families"', () => {
    const families = withoutUnmatched(familyDimension(context));
    expect(shares(families, '@alice')).toEqual({});
    expect(shares(families, '@joe')).toEqual({ smiths: 1 });
    expect(families.emptyItems.map(item => item.id)).not.toContain(
      NO_FAMILY_ID,
    );
  });
});

describe('getUnmatchedLabel', () => {
  it('names the unmatched rows by the people dimension involved', () => {
    expect(getUnmatchedLabel(['Tag'])).toBeNull();
    expect(getUnmatchedLabel(['Person'])).toBe(
      'Show transactions without people',
    );
    expect(getUnmatchedLabel(['Family'])).toBe(
      'Show transactions without a family',
    );
    expect(getUnmatchedLabel(['Person', 'Tag'])).toBe('Show unmatched rows');
  });
});

describe('gifts per person, by occasion', () => {
  it('stacks each person by tag (Split: Person, Series: Tag)', () => {
    const split = getReportDimension('Person', {
      ...context,
      peopleScope: {
        mode: 'selected',
        personIds: ['alice', 'bob', 'carol'],
      },
    });
    const series = getReportDimension('Tag', context);
    if (!split || !series) throw new Error('unknown dimension');

    const result = buildSeriesData({
      assets: [],
      debts: [
        row(-5000, '#xmas @alice'),
        row(-3000, '#xmas @bob'),
        row(-6000, '#bday @alice @carol'),
        row(-2000, '#easter @carol'),
      ],
      split,
      series,
      showEmpty: false,
      balanceTypeOp: 'totalDebts',
      sortByOp: 'name',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });

    const chart = Object.fromEntries(
      result.intervalData.map(entry => [
        entry.date,
        Object.fromEntries(
          result.data.map(seriesItem => [
            seriesItem.name,
            (entry as unknown as Record<string, number>)[seriesItem.id],
          ]),
        ),
      ]),
    );
    expect(chart).toEqual({
      '@alice': { '#bday': 3000, '#easter': 0, '#xmas': 5000 },
      '@Bob': { '#bday': 0, '#easter': 0, '#xmas': 3000 },
      '@carol': { '#bday': 3000, '#easter': 2000, '#xmas': 0 },
    });
    expect(result.totalDebts).toBe(-16000);
  });
});
