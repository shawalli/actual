// fork: people (fork-only file)
import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SpaceBetween } from '@actual-app/components/space-between';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { splitHandle } from '@actual-app/core/shared/people';
import type { PersonEntity } from '@actual-app/core/types/models';

import { useRenamePersonWithPreview } from '#hooks/useRenamePersonWithPreview';
import { useUpdatePersonMutation } from '#people';

import { LabeledInput } from './LegacyReview';

/**
 * Marks a legacy handle as a person. The handle stays as it is in the notes;
 * renaming it is a separate, optional step.
 */
export function PersonReviewForm({ row }: { row: PersonEntity }) {
  const { t } = useTranslation();
  const guess = splitHandle(row.handle);
  const [firstName, setFirstName] = useState(row.firstName || guess.first);
  const [lastName, setLastName] = useState(row.lastName || guess.last);
  const [newHandle, setNewHandle] = useState('');
  const { mutate: updatePerson, isPending } = useUpdatePersonMutation();
  const { rename } = useRenamePersonWithPreview();

  return (
    <View style={{ gap: 12 }}>
      <SpaceBetween gap={10}>
        <LabeledInput
          label={t('First name')}
          value={firstName}
          onChange={setFirstName}
        />
        <LabeledInput
          label={t('Last name')}
          value={lastName}
          onChange={setLastName}
        />
      </SpaceBetween>
      <SpaceBetween gap={10} style={{ alignItems: 'flex-end' }}>
        <Button
          variant="primary"
          isDisabled={isPending}
          onPress={() =>
            // The handle stays: legacy:false keeps it even though the
            // names change.
            updatePerson({
              id: row.id,
              firstName,
              lastName,
              legacy: false,
            })
          }
        >
          <Trans>Save as a person</Trans>
        </Button>
      </SpaceBetween>

      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 12, color: theme.tableTextLight }}>
          <Trans>Want a different handle? Rename it separately:</Trans>
        </Text>
        <SpaceBetween gap={10} style={{ alignItems: 'flex-end' }}>
          <LabeledInput
            label={t('New handle')}
            value={newHandle}
            onChange={setNewHandle}
            placeholder={`@${row.handle}`}
          />
          <Button
            isDisabled={!newHandle.trim()}
            onPress={() => {
              void rename(row, newHandle.trim().replace(/^@+/, ''));
              setNewHandle('');
            }}
          >
            <Trans>Rename</Trans>
          </Button>
        </SpaceBetween>
      </View>
    </View>
  );
}
