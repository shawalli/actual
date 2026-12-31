// fork: people (fork-only file)
import React from 'react';
import { MemoryRouter } from 'react-router';

import { initServer } from '@actual-app/core/platform/client/connection';
import type { PersonEntity } from '@actual-app/core/types/models';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';
import { peopleQueries } from '#people';

import { ManagePeople } from './ManagePeople';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

const jane: PersonEntity = {
  id: 'jane',
  kind: 'person',
  handle: 'jane-smith',
  firstName: 'Jane',
  lastName: 'Smith',
  handleCustom: false,
};
const smiths: PersonEntity = {
  id: 'smiths',
  kind: 'family',
  handle: 'smiths',
  lastName: 'Smiths',
  handleCustom: true,
  memberIds: ['jane'],
};
const joejane: PersonEntity = {
  id: 'joejane',
  kind: 'person',
  handle: 'joejanesmith',
  firstName: 'Joejanesmith',
  lastName: '',
  legacy: true,
};

function setup(people: PersonEntity[]) {
  const calls: Array<[string, unknown]> = [];
  const record = (name: string) => async (args: unknown) => {
    calls.push([name, args]);
    return 'id';
  };
  // The bulk handlers take the ids and return them
  const recordIds = (name: string) => async (ids: string[]) => {
    calls.push([name, ids]);
    return ids;
  };
  // The handlers return ids or rows; the tests only look at what they get
  const recordRow = (name: string) => async (args: unknown) => {
    calls.push([name, args]);
    return joejane;
  };
  initServer({
    'people-get': async () => people,
    'people-create': recordRow('people-create'),
    'people-update': record('people-update'),
    'people-convert-to-family': recordRow('people-convert-to-family'),
    'people-rename-preview': async () => 0,
    'people-rename': record('people-rename'),
    'people-hide-all': recordIds('people-hide-all'),
    'people-unhide-all': recordIds('people-unhide-all'),
    'people-delete-all': recordIds('people-delete-all'),
    'families-suggest-handles': async () => ['smith-family-2', 'the-smiths'],
  });
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(peopleQueries.list().queryKey, people);
  const store = configureTestAppStore({ queryClient });
  render(
    <TestProviders store={store} queryClient={queryClient}>
      <MemoryRouter>
        <ManagePeople />
      </MemoryRouter>
    </TestProviders>,
  );
  return { calls };
}

describe('ManagePeople', () => {
  it('lists people, and families on their own tab', async () => {
    setup([jane, smiths]);
    await act(() => Promise.resolve());

    expect(screen.getByText('Jane')).toBeInTheDocument();
    // The generated handle shows, as the muted default
    expect(screen.getAllByText('@jane-smith').length).toBeGreaterThan(0);
    expect(screen.queryByText('@smiths')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Families' }));
    expect(screen.getAllByText('@smiths').length).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', { name: 'Reset handle to @smiths-family' }),
    ).toBeInTheDocument();
  });

  it('shows which family each person is in', async () => {
    const solo: PersonEntity = {
      ...jane,
      id: 'solo',
      handle: 'sam-solo',
      firstName: 'Sam',
      lastName: 'Solo',
    };
    const doe: PersonEntity = {
      ...smiths,
      id: 'does',
      handle: 'doe-family',
      lastName: 'Doe',
      memberIds: ['jane'],
    };
    setup([jane, solo, smiths, doe]);
    await act(() => Promise.resolve());

    expect(screen.getByText('Family', { exact: true })).toBeInTheDocument();
    const cells = screen.getAllByTestId('family').map(cell => cell.textContent);
    // Jane is in two families, Sam in none
    expect(cells).toEqual(['Doe, Smiths', '']);
  });

  it('adds a person, generating the handle from the name', async () => {
    const { calls } = setup([jane]);
    await act(() => Promise.resolve());

    await userEvent.click(
      screen.getByRole('button', { name: 'Add new person' }),
    );
    await userEvent.type(screen.getByLabelText('First name'), 'Joe');
    await userEvent.type(screen.getByLabelText('Last name'), 'Smith');
    expect(screen.getByLabelText('Handle')).toHaveAttribute(
      'placeholder',
      '@joe-smith',
    );
    await userEvent.click(screen.getByTestId('add-button'));

    expect(calls).toEqual([
      [
        'people-create',
        expect.objectContaining({
          kind: 'person',
          firstName: 'Joe',
          lastName: 'Smith',
          handle: undefined,
        }),
      ],
    ]);
  });

  it('will not add a person whose generated handle is taken', async () => {
    setup([jane]);
    await act(() => Promise.resolve());

    await userEvent.click(
      screen.getByRole('button', { name: 'Add new person' }),
    );
    await userEvent.type(screen.getByLabelText('First name'), 'jane');
    await userEvent.type(screen.getByLabelText('Last name'), 'SMITH');

    expect(screen.getByTestId('add-button')).toBeDisabled();
    expect(
      screen.getByText(/@jane-smith is already taken/),
    ).toBeInTheDocument();
  });

  it('offers free handles when a second family takes the default', async () => {
    const family: PersonEntity = {
      ...smiths,
      handle: 'smith-family',
      lastName: 'Smith',
    };
    const { calls } = setup([family]);
    await act(() => Promise.resolve());

    await userEvent.click(screen.getByRole('button', { name: 'Families' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Add new family' }),
    );
    await userEvent.type(screen.getByLabelText('Family name'), 'Smith');
    await userEvent.click(
      await screen.findByRole('button', { name: '@smith-family-2' }),
    );
    await userEvent.click(screen.getByTestId('add-button'));

    expect(calls).toEqual([
      [
        'people-create',
        expect.objectContaining({
          kind: 'family',
          lastName: 'Smith',
          handle: 'smith-family-2',
        }),
      ],
    ]);
  });
});

describe('bulk actions', () => {
  const joe: PersonEntity = {
    id: 'joe',
    kind: 'person',
    handle: 'joe-smith',
    firstName: 'Joe',
    lastName: 'Smith',
  };
  const sam: PersonEntity = {
    id: 'sam',
    kind: 'person',
    handle: 'sam-solo',
    firstName: 'Sam',
    lastName: 'Solo',
  };

  // The first select cell is the header's; the rest are the rows, in order
  const rowSelect = (index: number) =>
    screen.getAllByTestId('select')[index + 1];

  it('hides every selected person at once', async () => {
    const { calls } = setup([jane, joe, sam]);
    await act(() => Promise.resolve());

    await userEvent.click(rowSelect(0));
    await userEvent.click(rowSelect(1));
    await userEvent.click(screen.getByRole('button', { name: '2 People' }));
    await userEvent.click(screen.getByRole('button', { name: /^Hide/ }));

    expect(calls).toEqual([['people-hide-all', ['jane', 'joe']]]);
  });

  it('deletes every selected person at once', async () => {
    const { calls } = setup([jane, joe, sam]);
    await act(() => Promise.resolve());

    await userEvent.click(rowSelect(1));
    await userEvent.click(rowSelect(2));
    await userEvent.click(screen.getByRole('button', { name: '2 People' }));
    await userEvent.click(screen.getByRole('button', { name: /^Delete/ }));

    expect(calls).toEqual([['people-delete-all', ['joe', 'sam']]]);
  });

  it('selects everyone from the header, and only offers rename for one row', async () => {
    setup([jane, joe, sam]);
    await act(() => Promise.resolve());

    await userEvent.click(screen.getAllByTestId('select')[0]);
    await userEvent.click(screen.getByRole('button', { name: '3 People' }));
    expect(
      screen.queryByRole('button', { name: /^Rename handle/ }),
    ).not.toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getAllByTestId('select')[0]);
    await userEvent.click(rowSelect(0));
    await userEvent.click(screen.getByRole('button', { name: '1 People' }));
    expect(
      screen.getByRole('button', { name: /^Rename handle/ }),
    ).toBeInTheDocument();
  });

  it('offers adding people to a family, but not families', async () => {
    setup([jane, joe, smiths]);
    await act(() => Promise.resolve());

    await userEvent.click(rowSelect(0));
    await userEvent.click(screen.getByRole('button', { name: '1 People' }));
    expect(
      screen.getByRole('button', { name: /^Add to family/ }),
    ).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');

    await userEvent.click(screen.getByRole('button', { name: 'Families' }));
    await userEvent.click(rowSelect(0));
    await userEvent.click(screen.getByRole('button', { name: '1 Families' }));
    expect(
      screen.queryByRole('button', { name: /^Add to family/ }),
    ).not.toBeInTheDocument();
  });

  it('drops the selection when switching tabs', async () => {
    setup([jane, joe, smiths]);
    await act(() => Promise.resolve());

    await userEvent.click(rowSelect(0));
    expect(
      screen.getByRole('button', { name: '1 People' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Families' }));
    expect(
      screen.queryByRole('button', { name: /^\d+ (People|Families)$/ }),
    ).not.toBeInTheDocument();
  });
});

describe('legacy review', () => {
  const other: PersonEntity = {
    id: 'other',
    kind: 'person',
    handle: 'sam',
    firstName: 'Sam',
    legacy: true,
  };

  it('shows how many are left and skips to the next', async () => {
    setup([joejane, other]);
    await act(() => Promise.resolve());

    await userEvent.click(screen.getByRole('button', { name: /Review/ }));
    expect(screen.getByText('2 left')).toBeInTheDocument();
    expect(screen.getByText('@joejanesmith')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(screen.getByText('@sam')).toBeInTheDocument();
  });

  it('resolves a handle as a person and keeps the handle', async () => {
    const { calls } = setup([joejane]);
    await act(() => Promise.resolve());

    await userEvent.click(screen.getByRole('button', { name: /Review/ }));
    const first = screen.getByLabelText('First name');
    await userEvent.clear(first);
    await userEvent.type(first, 'Joe');
    await userEvent.type(screen.getByLabelText('Last name'), 'Smith');
    await userEvent.click(
      screen.getByRole('button', { name: 'Save as a person' }),
    );

    expect(calls).toEqual([
      [
        'people-update',
        { id: 'joejane', firstName: 'Joe', lastName: 'Smith', legacy: false },
      ],
    ]);
  });

  it('converts a handle into a family with existing and new members', async () => {
    const { calls } = setup([joejane, jane]);
    await act(() => Promise.resolve());

    await userEvent.click(screen.getByRole('button', { name: /Review/ }));
    await userEvent.click(screen.getByRole('button', { name: 'A family' }));
    await userEvent.type(screen.getByLabelText('Family name'), 'Smith');

    await userEvent.click(
      await screen.findByRole('radio', { name: '@smith-family-2' }),
    );

    await userEvent.type(
      screen.getByRole('textbox', { name: 'Choose existing people' }),
      'jane',
    );
    await userEvent.click(
      await screen.findByRole('button', { name: '@jane-smith' }),
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Add a new person' }),
    );
    await userEvent.type(screen.getByLabelText('First name'), 'Joe');
    await userEvent.click(
      screen.getByRole('button', { name: 'Save as a family' }),
    );

    expect(calls).toEqual([
      [
        'people-convert-to-family',
        {
          id: 'joejane',
          lastName: 'Smith',
          handle: 'smith-family-2',
          memberIds: ['jane'],
          members: [
            { firstName: 'Joe', lastName: undefined, handle: undefined },
          ],
        },
      ],
    ]);
  });

  it('keeps the current handle by leaving it out of the conversion', async () => {
    const { calls } = setup([joejane]);
    await act(() => Promise.resolve());

    await userEvent.click(screen.getByRole('button', { name: /Review/ }));
    await userEvent.click(screen.getByRole('button', { name: 'A family' }));
    await userEvent.type(screen.getByLabelText('Family name'), 'Smith');
    await userEvent.click(
      screen.getByRole('button', { name: 'Save as a family' }),
    );

    expect(calls).toEqual([
      [
        'people-convert-to-family',
        expect.objectContaining({ id: 'joejane', handle: undefined }),
      ],
    ]);
  });
});
