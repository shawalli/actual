// fork: people-tags (fork-only file)
import type { PersonEntity } from '@actual-app/core/types/models';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';
import { peopleQueries } from '#people';

import { NotesTagFormatter } from './NotesTagFormatter';

const people: PersonEntity[] = [
  {
    id: 'jane',
    kind: 'person',
    handle: 'jane-smith',
    firstName: 'Jane',
    lastName: 'Smith',
  },
  { id: 'smiths', kind: 'family', handle: 'smiths', lastName: 'Smiths' },
];

function setup(props: Partial<Parameters<typeof NotesTagFormatter>[0]>) {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(peopleQueries.list().queryKey, people);
  const store = configureTestAppStore({ queryClient });
  render(
    <TestProviders store={store} queryClient={queryClient}>
      <NotesTagFormatter notes="" {...props} />
    </TestProviders>,
  );
}

describe('NotesTagFormatter person chips', () => {
  it("removes a person from the note with the chip's remove button", async () => {
    const onNotesChange = vi.fn();
    setup({ notes: 'lunch @Jane-Smith #food', onNotesChange });

    await userEvent.click(screen.getByLabelText('Remove @Jane-Smith'));

    expect(onNotesChange).toHaveBeenCalledWith('lunch #food');
  });

  it('removes only the chosen one of two people', async () => {
    const onNotesChange = vi.fn();
    setup({ notes: '@jane-smith and @smiths', onNotesChange });

    await userEvent.click(screen.getByLabelText('Remove @smiths'));

    expect(onNotesChange).toHaveBeenCalledWith('@jane-smith and');
  });

  it("has no remove button when the notes can't be changed", () => {
    setup({ notes: 'lunch @jane-smith' });

    expect(screen.queryByLabelText('Remove @jane-smith')).toBeNull();
    expect(screen.getByRole('button', { name: '@jane-smith' })).toBeVisible();
  });

  it('still opens the filter when the chip itself is pressed', async () => {
    const onNotesTagClick = vi.fn();
    const onNotesChange = vi.fn();
    setup({ notes: 'lunch @jane-smith', onNotesTagClick, onNotesChange });

    await userEvent.click(screen.getByRole('button', { name: '@jane-smith' }));

    expect(onNotesTagClick).toHaveBeenCalledWith('@jane-smith');
    expect(onNotesChange).not.toHaveBeenCalled();
  });
});
