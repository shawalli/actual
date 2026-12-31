// fork: people-tags (fork-only file)
import React from 'react';
import { useTranslation } from 'react-i18next';

import { Cell, SelectCell, TableHeader } from '#components/table';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';

export function PeopleHeader({ kind }: { kind: 'person' | 'family' }) {
  const { t } = useTranslation();
  const selectedItems = useSelectedItems();
  const dispatchSelected = useSelectedDispatch();

  return (
    <TableHeader>
      <SelectCell
        exposed
        focused={false}
        selected={selectedItems.size > 0}
        onSelect={e =>
          dispatchSelected({ type: 'select-all', isRangeSelect: e.shiftKey })
        }
      />
      {kind === 'person' ? (
        <>
          <Cell value={t('First')} width={110} />
          <Cell value={t('Last')} width={110} />
        </>
      ) : (
        <Cell value={t('Family')} width={160} />
      )}
      <Cell value={t('Tag')} width={150} />
      <Cell value="" width={55} />
      {kind === 'person' && <Cell value={t('Family')} width={130} />}
      {kind === 'family' && <Cell value={t('Members')} width={200} />}
      <Cell value={t('Color')} width={115} />
      <Cell value={t('Description')} width="flex" />
    </TableHeader>
  );
}
