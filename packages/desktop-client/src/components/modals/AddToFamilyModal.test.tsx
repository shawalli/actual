// fork: people-tags (fork-only file)
import { initServer } from '@actual-app/core/platform/client/connection';
import type { PersonEntity } from '@actual-app/core/types/models';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';
import { pushModal } from '#modals/modalsSlice';
import { peopleQueries } from '#people';

import { AddToFamilyModal } from './AddToFamilyModal';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

const person = (id: string, first: string, last: string): PersonEntity => ({
  id,
  kind: 'person',
  handle: `${first}-${last}`.toLowerCase(),
  firstName: first,
  lastName: last,
});

const jane = person('jane', 'Jane', 'Smith');
const joe = person('joe', 'Joe', 'Doe');
const sam = person('sam', 'Sam', 'Solo');
const smiths: PersonEntity = {
  id: 'smiths',
  kind: 'family',
  handle: 'smith-family',
  lastName: 'Smith',
  memberIds: ['jane'],
};
const does: PersonEntity = {
  id: 'does',
  kind: 'family',
  handle: 'doe-family',
  lastName: 'Doe',
  memberIds: ['joe'],
};

async function setup(
  personIds: string[],
  people = [jane, joe, sam, smiths, does],
) {
  const calls: unknown[] = [];
  initServer({
    'people-get': async () => people,
    'families-move-members': async (args: unknown) => {
      calls.push(args);
      return 'smiths';
    },
    'families-suggest-handles': async () => ['smith-family-2', 'the-smiths'],
  });
  const onDone = vi.fn();
  const onRemove = vi.fn();
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(peopleQueries.list().queryKey, people);
  const store = configureTestAppStore({ queryClient });
  const options = { personIds, onDone, onRemove };
  store.dispatch(
    pushModal({ modal: { name: 'people-add-to-family', options } }),
  );
  render(
    <TestProviders queryClient={queryClient} store={store}>
      <AddToFamilyModal {...options} />
    </TestProviders>,
  );
  await act(() => Promise.resolve());
  return { calls, onDone, onRemove };
}

describe('AddToFamilyModal', () => {
  it('adds people who are in no family straight to the chosen family', async () => {
    const { calls, onDone } = await setup(['sam']);

    await userEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(calls).toEqual([{ personIds: ['sam'], familyId: 'smiths' }]);
    expect(onDone).toHaveBeenCalled();
  });

  it('warns before moving someone out of another family, and moves on confirm', async () => {
    const { calls, onDone } = await setup(['sam', 'joe']);

    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(calls).toEqual([]);
    expect(screen.getByText('Joe Doe is in Doe')).toBeInTheDocument();
    // Sam isn't in a family, so he isn't listed as being moved
    expect(screen.queryByText(/Sam Solo is in/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Move' }));

    expect(calls).toEqual([{ personIds: ['sam', 'joe'], familyId: 'smiths' }]);
    expect(onDone).toHaveBeenCalled();
  });

  it('changes nothing when the warning is backed out of', async () => {
    const { calls, onDone } = await setup(['joe']);

    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(calls).toEqual([]);
    expect(onDone).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'Continue' }),
    ).toBeInTheDocument();
  });

  it('does not warn for someone who is already in the chosen family', async () => {
    const { calls } = await setup(['jane']);

    expect(screen.getByText('1 already in this family')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(calls).toEqual([{ personIds: ['jane'], familyId: 'smiths' }]);
  });

  it('creates a new family, and warns about anyone leaving theirs', async () => {
    const { calls } = await setup(['jane', 'sam']);

    await userEvent.click(screen.getByRole('button', { name: 'New family' }));
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Family name'), 'Lee');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Jane Smith is in Smith')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Move' }));

    expect(calls).toEqual([
      {
        personIds: ['jane', 'sam'],
        newFamily: { lastName: 'Lee', handle: undefined },
      },
    ]);
  });

  it('offers free handles when the new family name is taken', async () => {
    const { calls } = await setup(['sam']);

    await userEvent.click(screen.getByRole('button', { name: 'New family' }));
    await userEvent.type(screen.getByLabelText('Family name'), 'Smith');

    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    await userEvent.click(
      await screen.findByRole('button', { name: '@smith-family-2' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(calls).toEqual([
      {
        personIds: ['sam'],
        newFamily: { lastName: 'Smith', handle: 'smith-family-2' },
      },
    ]);
  });

  it("takes someone out of the list with their pill's x, and out of the selection", async () => {
    const { calls, onRemove } = await setup(['sam', 'jane']);
    expect(
      screen.getByRole('heading', { name: 'Add 2 people to a family' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText('Remove @jane-smith'));

    expect(onRemove).toHaveBeenCalledWith('jane');
    expect(
      screen.getByRole('heading', { name: 'Add 1 people to a family' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Remove @jane-smith'),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(calls).toEqual([{ personIds: ['sam'], familyId: 'smiths' }]);
  });

  it('drops the warning once the person who needed it is removed', async () => {
    await setup(['sam', 'joe']);
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Joe Doe is in Doe')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await userEvent.click(screen.getByLabelText('Remove @joe-doe'));

    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it('starts on a new family when there are no families yet', async () => {
    await setup(['sam'], [jane, joe, sam]);

    expect(screen.getByLabelText('Family name')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Existing family' }),
    ).toBeDisabled();
  });
});
