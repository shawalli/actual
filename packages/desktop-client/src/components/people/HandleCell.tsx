// fork: people (fork-only file)
import React from 'react';
import type { KeyboardEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { theme } from '@actual-app/components/theme';
import type { PersonEntity } from '@actual-app/core/types/models';

import { Cell, InputCell } from '#components/table';

type HandleCellProps = {
  person: PersonEntity;
  /** The handle the name would generate, shown muted while it isn't custom. */
  generatedHandle: string;
  focusedField: string | null;
  onEdit: (id: string | null, field?: string) => void;
  onRename: (handle: string) => void;
};

/**
 * The Handle column. While the handle isn't custom it shows the generated handle
 * muted; typing a handle makes it custom, and Reset renames it back.
 */
export function HandleCell({
  person,
  generatedHandle,
  focusedField,
  onEdit,
  onRename,
}: HandleCellProps) {
  const { t } = useTranslation();

  const rename = (value: string) => {
    const handle = value.trim().replace(/^@+/, '');
    if (!handle || handle === person.handle) return;
    onRename(handle);
  };

  // Enter is handled here so the table navigator doesn't move editing to the
  // next row, which may be a different person once the list re-sorts.
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      rename(e.currentTarget.value);
      onEdit(null);
    }
  };

  const isGenerated = !person.handleCustom;

  return (
    <>
      <InputCell
        width={150}
        name="handle"
        textAlign="flex"
        exposed={focusedField === 'handle'}
        onExpose={name => onEdit(person.id, name)}
        value={`@${person.handle}`}
        valueStyle={{
          opacity: person.hidden ? 0.5 : undefined,
          color: isGenerated ? theme.tableTextLight : undefined,
          fontStyle: isGenerated ? 'italic' : undefined,
        }}
        inputProps={{
          value: person.handle,
          onUpdate: rename,
          onKeyDownCapture: onKeyDown,
        }}
      />
      <Cell width={55} plain style={{ padding: '0 4px' }}>
        {person.handleCustom && generatedHandle && (
          <Button
            variant="bare"
            style={{ fontSize: 12 }}
            aria-label={t('Reset handle to @{{handle}}', {
              handle: generatedHandle,
            })}
            onPress={() => onRename(generatedHandle)}
          >
            <Trans>Reset</Trans>
          </Button>
        )}
      </Cell>
    </>
  );
}
