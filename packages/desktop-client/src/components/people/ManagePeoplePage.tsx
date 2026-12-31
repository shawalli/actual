// fork: people-tags (fork-only file)
import React from 'react';
import { useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';

import { MobilePageHeader, Page } from '#components/Page';
import { SettingsBackButton } from '#components/settings/SettingsBackButton';

import { ManagePeople } from './ManagePeople';

export const ManagePeoplePage = () => {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();

  if (!isNarrowWidth) {
    return <ManagePeople />;
  }

  return (
    <Page
      header={
        <MobilePageHeader
          title={t('People')}
          leftContent={<SettingsBackButton />}
        />
      }
    >
      <ManagePeople />
    </Page>
  );
};
