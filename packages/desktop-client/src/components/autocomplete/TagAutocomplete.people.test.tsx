// fork: people-tags (fork-only file)
import { useState } from 'react';

import type { PersonEntity } from '@actual-app/core/types/models';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';
import { peopleQueries } from '#people';

import { TagAutocomplete } from './TagAutocomplete';

const people: PersonEntity[] = [
  {
    id: 'jane',
    kind: 'person',
    handle: 'Jane-Smith',
    firstName: 'Jane',
    lastName: 'Smith',
  },
  { id: 'smiths', kind: 'family', handle: 'smiths', lastName: 'Smith' },
  {
    id: 'hidden',
    kind: 'person',
    handle: 'hidden-one',
    firstName: 'Hidden',
    hidden: true,
  },
];

function Notes() {
  const [value, setValue] = useState('');
  return <TagAutocomplete inputValue={value} setInputValue={setValue} />;
}

function setup() {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(peopleQueries.list().queryKey, people);
  const store = configureTestAppStore({ queryClient });
  render(
    <TestProviders store={store} queryClient={queryClient}>
      <Notes />
    </TestProviders>,
  );
  return screen.getByRole('combobox');
}

describe('TagAutocomplete with @', () => {
  it('lists people and families for a single leading @, never hidden ones', async () => {
    const input = setup();
    await userEvent.type(input, 'lunch @');

    expect(
      await screen.findByRole('option', { name: '@Jane-Smith' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '@smiths' })).toBeInTheDocument();
    expect(
      screen.queryByRole('option', { name: '@hidden-one' }),
    ).not.toBeInTheDocument();
  });

  it('matches names and inserts @handle with the stored casing', async () => {
    const input = setup();
    await userEvent.type(input, 'with @jan');
    await userEvent.click(
      await screen.findByRole('option', { name: '@Jane-Smith' }),
    );

    expect(input).toHaveValue('with @Jane-Smith ');
  });

  it('does not open for the @@ escape', async () => {
    const input = setup();
    await userEvent.type(input, 'with @@');

    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });
});
