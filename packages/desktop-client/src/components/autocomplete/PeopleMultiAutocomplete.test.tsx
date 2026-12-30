// fork: people-tags (fork-only file)
import { useState } from 'react';

import type { PersonEntity } from '@actual-app/core/types/models';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { TestProviders } from '#mocks';

import { FamilyMultiAutocomplete } from './FamilyMultiAutocomplete';
import { PeopleMultiAutocomplete } from './PeopleMultiAutocomplete';

const people: PersonEntity[] = [
  {
    id: 'jane',
    kind: 'person',
    handle: 'jane-smith',
    firstName: 'Jane',
    lastName: 'Smith',
  },
  {
    id: 'joe',
    kind: 'person',
    handle: 'joe-smith',
    firstName: 'Joe',
    lastName: 'Smith',
  },
  {
    id: 'solo',
    kind: 'person',
    handle: 'sam-solo',
    firstName: 'Sam',
    lastName: 'Solo',
  },
  {
    id: 'smiths',
    kind: 'family',
    handle: 'smiths',
    lastName: 'Smiths',
    memberIds: ['jane', 'joe'],
  },
];

function Picker({
  kind,
  initial = [],
}: {
  kind: 'people' | 'families';
  initial?: string[];
}) {
  const [value, setValue] = useState<string[]>(initial);
  const Editor =
    kind === 'people' ? PeopleMultiAutocomplete : FamilyMultiAutocomplete;
  return (
    <TestProviders>
      <Editor
        people={people}
        value={value}
        setValue={setValue}
        embedded
        inputProps={{ 'aria-label': 'Choose' }}
      />
      <output>{value.join(',')}</output>
    </TestProviders>
  );
}

describe('PeopleMultiAutocomplete', () => {
  it('suggests each member of a typed family, and one entry for all of them', async () => {
    const user = userEvent.setup();
    render(<Picker kind="people" />);

    await user.type(screen.getByRole('textbox', { name: 'Choose' }), 'smiths');

    expect(
      screen.getByRole('button', { name: 'Jane Smith, Smiths member' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Joe Smith, Smiths member' }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Add all Smiths members' }),
    );
    expect(screen.getByRole('status')).toHaveTextContent('jane,joe');
  });

  it('never adds the family itself as a person value', async () => {
    const user = userEvent.setup();
    render(<Picker kind="people" />);

    await user.type(screen.getByRole('textbox', { name: 'Choose' }), 'smiths');

    expect(
      screen.queryByRole('button', { name: '@smiths' }),
    ).not.toBeInTheDocument();
  });
});

describe('FamilyMultiAutocomplete', () => {
  it("suggests a typed person's family", async () => {
    const user = userEvent.setup();
    render(<Picker kind="families" />);

    await user.type(screen.getByRole('textbox', { name: 'Choose' }), 'jane');
    await user.click(
      screen.getByRole('button', { name: 'Smiths, via Jane Smith' }),
    );

    expect(screen.getByRole('status')).toHaveTextContent('smiths');
  });

  it('shows a disabled hint for a person in no family, which adds nothing', async () => {
    const user = userEvent.setup();
    render(<Picker kind="families" />);

    await user.type(screen.getByRole('textbox', { name: 'Choose' }), 'solo');
    const hint = screen.getByRole('button', {
      name: "Sam Solo isn't in a family",
    });
    expect(hint).toHaveAttribute('aria-disabled', 'true');

    await user.click(hint);
    expect(screen.getByRole('status')).toHaveTextContent('');
  });
});
