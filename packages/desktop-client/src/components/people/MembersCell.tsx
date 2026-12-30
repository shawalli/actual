// fork: people-tags (fork-only file)
import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Popover } from '@actual-app/components/popover';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { PersonEntity } from '@actual-app/core/types/models';

import { PeopleMultiAutocomplete } from '#components/autocomplete/PeopleMultiAutocomplete';
import { Cell } from '#components/table';
import { usePeople } from '#hooks/usePeople';
import { useSetFamilyMembersMutation } from '#people';

export function personDisplayName(person: PersonEntity) {
  return (
    [person.firstName, person.lastName].filter(Boolean).join(' ') ||
    `@${person.handle}`
  );
}

type MembersCellProps = {
  family: PersonEntity;
};

/** The member list of a family, as text; opens a multi-select to change it. */
export function MembersCell({ family }: MembersCellProps) {
  const { t } = useTranslation();
  const { data: people = [] } = usePeople();
  const { mutate: setMembers } = useSetFamilyMembersMutation();
  const triggerRef = useRef(null);
  const [open, setOpen] = useState(false);

  const memberIds = family.memberIds ?? [];
  const names = memberIds
    .map(id => people.find(person => person.id === id))
    .filter(person => person != null)
    .map(personDisplayName);

  return (
    <Cell width={200} plain style={{ padding: '0 5px' }}>
      <Button
        ref={triggerRef}
        variant="bare"
        style={{
          width: '100%',
          justifyContent: 'flex-start',
          opacity: family.hidden ? 0.5 : undefined,
          color: names.length ? undefined : theme.tableTextLight,
          fontStyle: names.length ? undefined : 'italic',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
        onPress={() => setOpen(true)}
      >
        {names.length ? names.join(', ') : t('No members')}
      </Button>
      <Popover
        triggerRef={triggerRef}
        placement="bottom start"
        isOpen={open}
        onOpenChange={() => setOpen(false)}
      >
        <View style={{ padding: 10, width: 320 }}>
          <PeopleMultiAutocomplete
            embedded
            value={memberIds}
            // A family can't contain itself or another family
            people={people.filter(person => person.id !== family.id)}
            setValue={personIds =>
              setMembers({ familyId: family.id, personIds })
            }
            inputProps={{ placeholder: t('Choose members') }}
          />
        </View>
      </Popover>
    </Cell>
  );
}
