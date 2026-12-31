// fork: people-tags (fork-only file)
import React, { memo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { theme } from '@actual-app/components/theme';
import { generateHandle } from '@actual-app/core/shared/people';
import type { PersonEntity } from '@actual-app/core/types/models';

import { Cell, InputCell, Row, SelectCell } from '#components/table';
import { usePeople } from '#hooks/usePeople';
import { useProperFocus } from '#hooks/useProperFocus';
import { useRenamePersonWithPreview } from '#hooks/useRenamePersonWithPreview';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';
import { useUpdatePersonMutation } from '#people';

import { ActivityButtonCell } from './ActivityButtonCell';
import { HandleCell } from './HandleCell';
import { PersonEditor } from './PersonEditor';
import { usePersonRowMenu } from './usePersonRowMenu';

type PersonRowProps = {
  person: PersonEntity;
  hovered?: boolean;
  onHover: (id?: string) => void;
  focusedField: string | null;
  onEdit: (id: string | null, field?: string) => void;
};

export const PersonRow = memo(
  ({ person, hovered, onHover, focusedField, onEdit }: PersonRowProps) => {
    const { t } = useTranslation();
    const dispatchSelected = useSelectedDispatch();
    const selectedIds = useSelectedItems();
    const selected = selectedIds.has(person.id);
    const triggerRef = useRef(null);
    const { data: allPeople = [] } = usePeople();
    // A person can be in more than one family, so list every one
    const familyNames = allPeople
      .filter(
        family =>
          family.kind === 'family' &&
          (family.memberIds ?? []).includes(person.id),
      )
      .map(family => family.lastName || `@${family.handle}`)
      .sort((a, b) => a.localeCompare(b));
    const colorButtonRef = useRef(null);
    useProperFocus(colorButtonRef, focusedField === 'color');
    const { mutate: updatePerson } = useUpdatePersonMutation();
    const { rename, confirmThen } = useRenamePersonWithPreview();
    const { onShowActivity } = usePersonRowMenu(person, triggerRef, onEdit);

    const generatedHandle = generateHandle(
      person.firstName ?? '',
      person.lastName ?? '',
    );

    // A name change regenerates the handle while it isn't custom, which
    // rewrites notes, so ask first when that touches any.
    const onUpdateName = (field: 'firstName' | 'lastName', value: string) => {
      const next = {
        firstName: person.firstName ?? '',
        lastName: person.lastName ?? '',
        [field]: value.trim(),
      };
      if ((person[field] ?? '') === next[field]) return;
      const apply = () => updatePerson({ id: person.id, [field]: value });
      const newHandle = generateHandle(next.firstName, next.lastName);
      if (!person.handleCustom && newHandle && newHandle !== person.handle) {
        void confirmThen(person, newHandle, apply);
      } else {
        apply();
      }
    };

    const nameCell = (field: 'firstName' | 'lastName', name: string) => (
      <InputCell
        width={110}
        name={name}
        textAlign="flex"
        exposed={focusedField === name}
        onExpose={n => onEdit(person.id, n)}
        value={person[field] || ''}
        valueStyle={{ opacity: person.hidden ? 0.5 : undefined }}
        inputProps={{
          value: person[field] || '',
          onUpdate: value => onUpdateName(field, value),
        }}
      />
    );

    return (
      <Row
        ref={triggerRef}
        data-test-id={person.id}
        style={{
          borderColor: selected ? theme.tableBorderSelected : 'none',
          backgroundColor: selected
            ? theme.tableRowBackgroundHighlight
            : hovered
              ? theme.tableRowBackgroundHover
              : theme.tableBackground,
        }}
        collapsed
        onMouseEnter={() => onHover(person.id)}
        onMouseLeave={() => onHover()}
      >
        <SelectCell
          exposed={hovered || selected || focusedField === 'select'}
          focused={focusedField === 'select'}
          onSelect={e => {
            dispatchSelected({
              type: 'select',
              id: person.id,
              isRangeSelect: e.shiftKey,
            });
          }}
          selected={selected}
        />

        {nameCell('firstName', 'first')}
        {nameCell('lastName', 'last')}

        <HandleCell
          person={person}
          generatedHandle={generatedHandle}
          focusedField={focusedField}
          onEdit={onEdit}
          onRename={handle => void rename(person, handle)}
        />

        <Cell
          width={130}
          value={familyNames.join(', ')}
          valueStyle={{ opacity: person.hidden ? 0.5 : undefined }}
          name="family"
        />

        <Cell width={115} plain style={{ padding: '5px', display: 'block' }}>
          <PersonEditor person={person} ref={colorButtonRef} />
        </Cell>

        <InputCell
          width="flex"
          name="description"
          textAlign="flex"
          exposed={focusedField === 'description'}
          onExpose={name => onEdit(person.id, name)}
          value={person.description || t('No description')}
          valueStyle={{
            opacity: person.hidden ? 0.5 : undefined,
            fontStyle: !person.description ? 'italic' : undefined,
            color: !person.description ? theme.tableTextLight : undefined,
          }}
          inputProps={{
            value: person.description || '',
            onUpdate: description =>
              updatePerson({ id: person.id, description }),
            placeholder: t('No description'),
          }}
        />

        <ActivityButtonCell hidden={person.hidden} onSelect={onShowActivity} />
      </Row>
    );
  },
);

PersonRow.displayName = 'PersonRow';
