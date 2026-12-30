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
          <Cell value={t('First')} width={140} />
          <Cell value={t('Last')} width={140} />
        </>
      ) : (
        <Cell value={t('Family')} width={160} />
      )}
      <Cell value={t('Tag')} width={170} />
      <Cell value="" width={60} />
      {kind === 'family' && <Cell value={t('Members')} width={200} />}
      <Cell value={t('Color')} width={120} />
      <Cell value={t('Description')} width="flex" />
    </TableHeader>
  );
}
