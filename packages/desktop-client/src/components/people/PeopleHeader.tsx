// fork: people-tags (fork-only file)
import React from 'react';
import { useTranslation } from 'react-i18next';

import { Cell, TableHeader } from '#components/table';

export function PeopleHeader({ kind }: { kind: 'person' | 'family' }) {
  const { t } = useTranslation();

  return (
    <TableHeader>
      {kind === 'person' ? (
        <>
          <Cell value={t('First')} width={150} />
          <Cell value={t('Last')} width={150} />
        </>
      ) : (
        <Cell value={t('Family')} width={200} />
      )}
      <Cell value={t('Tag')} width={190} />
      <Cell value="" width={70} />
      {kind === 'family' && <Cell value={t('Members')} width={240} />}
      <Cell value={t('Color')} width={130} />
      <Cell value={t('Description')} width="flex" />
    </TableHeader>
  );
}
