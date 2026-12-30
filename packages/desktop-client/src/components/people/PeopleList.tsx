// fork: people-tags (fork-only file)
import React from 'react';

import { theme } from '@actual-app/components/theme';
import type { PersonEntity } from '@actual-app/core/types/models';

import { Table } from '#components/table';
import type { TableNavigator } from '#components/table';

import { FamilyRow } from './FamilyRow';
import { PersonRow } from './PersonRow';

type PeopleListProps = {
  navigator: TableNavigator<PersonEntity>;
  people: PersonEntity[];
  kind: 'person' | 'family';
  hoveredId?: string;
  onHover: (id?: string) => void;
};

export function PeopleList({
  navigator,
  people,
  kind,
  hoveredId,
  onHover,
}: PeopleListProps) {
  const Row = kind === 'family' ? FamilyRow : PersonRow;
  return (
    <Table
      navigator={navigator}
      items={people}
      backgroundColor={theme.tableBackground}
      renderItem={({ item, focusedField, onEdit }) => (
        <Row
          key={item.id}
          person={item}
          hovered={hoveredId === item.id}
          onHover={onHover}
          focusedField={focusedField}
          onEdit={onEdit}
        />
      )}
    />
  );
}
