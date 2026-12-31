// fork: people-tags (fork-only file)
import React, { memo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { theme } from '@actual-app/components/theme';
import { generateFamilyHandle } from '@actual-app/core/shared/people';
import type { PersonEntity } from '@actual-app/core/types/models';

import { Cell, InputCell, Row, SelectCell } from '#components/table';
import { useProperFocus } from '#hooks/useProperFocus';
import { useRenamePersonWithPreview } from '#hooks/useRenamePersonWithPreview';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';
import { useUpdatePersonMutation } from '#people';

import { ActivityButtonCell } from './ActivityButtonCell';
import { HandleCell } from './HandleCell';
import { MembersCell } from './MembersCell';
import { PersonEditor } from './PersonEditor';
import { usePersonRowMenu } from './usePersonRowMenu';

type FamilyRowProps = {
  person: PersonEntity;
  hovered?: boolean;
  onHover: (id?: string) => void;
  focusedField: string | null;
  onEdit: (id: string | null, field?: string) => void;
};

export const FamilyRow = memo(
  ({
    person: family,
    hovered,
    onHover,
    focusedField,
    onEdit,
  }: FamilyRowProps) => {
    const { t } = useTranslation();
    const dispatchSelected = useSelectedDispatch();
    const selectedIds = useSelectedItems();
    const selected = selectedIds.has(family.id);
    const triggerRef = useRef(null);
    const colorButtonRef = useRef(null);
    useProperFocus(colorButtonRef, focusedField === 'color');
    const { mutate: updatePerson } = useUpdatePersonMutation();
    const { rename, confirmThen } = useRenamePersonWithPreview();
    const { onShowActivity } = usePersonRowMenu(family, triggerRef, onEdit);

    const generatedHandle = generateFamilyHandle(family.lastName ?? '');

    const onUpdateName = (value: string) => {
      const lastName = value.trim();
      if ((family.lastName ?? '') === lastName) return;
      const apply = () => updatePerson({ id: family.id, lastName: value });
      const newHandle = generateFamilyHandle(lastName);
      if (!family.handleCustom && newHandle && newHandle !== family.handle) {
        void confirmThen(family, newHandle, apply);
      } else {
        apply();
      }
    };

    return (
      <Row
        ref={triggerRef}
        data-test-id={family.id}
        style={{
          borderColor: selected ? theme.tableBorderSelected : 'none',
          backgroundColor: selected
            ? theme.tableRowBackgroundHighlight
            : hovered
              ? theme.tableRowBackgroundHover
              : theme.tableBackground,
        }}
        collapsed
        onMouseEnter={() => onHover(family.id)}
        onMouseLeave={() => onHover()}
      >
        <SelectCell
          exposed={hovered || selected || focusedField === 'select'}
          focused={focusedField === 'select'}
          onSelect={e => {
            dispatchSelected({
              type: 'select',
              id: family.id,
              isRangeSelect: e.shiftKey,
            });
          }}
          selected={selected}
        />

        <InputCell
          width={160}
          name="last"
          textAlign="flex"
          exposed={focusedField === 'last'}
          onExpose={name => onEdit(family.id, name)}
          value={family.lastName || ''}
          valueStyle={{ opacity: family.hidden ? 0.5 : undefined }}
          inputProps={{
            value: family.lastName || '',
            onUpdate: onUpdateName,
          }}
        />

        <HandleCell
          person={family}
          generatedHandle={generatedHandle}
          focusedField={focusedField}
          onEdit={onEdit}
          onRename={handle => void rename(family, handle)}
        />

        <MembersCell family={family} />

        <Cell width={120} plain style={{ padding: '5px', display: 'block' }}>
          <PersonEditor person={family} ref={colorButtonRef} />
        </Cell>

        <InputCell
          width="flex"
          name="description"
          textAlign="flex"
          exposed={focusedField === 'description'}
          onExpose={name => onEdit(family.id, name)}
          value={family.description || t('No description')}
          valueStyle={{
            opacity: family.hidden ? 0.5 : undefined,
            fontStyle: !family.description ? 'italic' : undefined,
            color: !family.description ? theme.tableTextLight : undefined,
          }}
          inputProps={{
            value: family.description || '',
            onUpdate: description =>
              updatePerson({ id: family.id, description }),
            placeholder: t('No description'),
          }}
        />

        <ActivityButtonCell hidden={family.hidden} onSelect={onShowActivity} />
      </Row>
    );
  },
);

FamilyRow.displayName = 'FamilyRow';
