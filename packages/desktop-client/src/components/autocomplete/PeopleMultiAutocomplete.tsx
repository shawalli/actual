// fork: people-tags (fork-only file)
import type { ComponentProps } from 'react';

import { PeopleValueAutocomplete } from './PeopleValueAutocomplete';

type PeopleMultiAutocompleteProps = Omit<
  ComponentProps<typeof PeopleValueAutocomplete>,
  'mode'
>;

/** Value editor for `hasPeople`: person ids, with a family's members suggested. */
export function PeopleMultiAutocomplete(props: PeopleMultiAutocompleteProps) {
  return <PeopleValueAutocomplete {...props} mode="people" />;
}
