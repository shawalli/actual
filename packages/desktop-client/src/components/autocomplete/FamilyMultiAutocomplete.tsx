// fork: people-tags (fork-only file)
import type { ComponentProps } from 'react';

import { PeopleValueAutocomplete } from './PeopleValueAutocomplete';

type FamilyMultiAutocompleteProps = Omit<
  ComponentProps<typeof PeopleValueAutocomplete>,
  'mode'
>;

/** Value editor for `hasFamilies`: family ids, with a person's families suggested. */
export function FamilyMultiAutocomplete(props: FamilyMultiAutocompleteProps) {
  return <PeopleValueAutocomplete {...props} mode="families" />;
}
