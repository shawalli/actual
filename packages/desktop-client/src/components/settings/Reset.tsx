import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { ButtonWithLoading } from '@actual-app/components/button';
import { Paragraph } from '@actual-app/components/paragraph';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';

import { resetSync } from '#app/appSlice';
import { useLocalPref } from '#hooks/useLocalPref';
import { useMetadataPref } from '#hooks/useMetadataPref';
import { useDispatch } from '#redux';

import { SettingsRow } from './SettingsRow';

export function ResetCache() {
  const { t } = useTranslation();
  const [resetting, setResetting] = useState(false);

  async function onResetCache() {
    setResetting(true);
    await send('reset-budget-cache');
    setResetting(false);
  }

  return (
    <SettingsRow
      title={t('Budget cache')}
      description={
        <Trans>
          <span>Reset budget cache</span> will clear all cached values for the
          budget and recalculate the entire budget. All values in the budget are
          cached for performance reasons, and if there is a bug in the cache you
          won't see correct values. There is no danger in resetting the cache.
          Hopefully you never have to do this.
        </Trans>
      }
      control={
        <ButtonWithLoading isLoading={resetting} onPress={onResetCache}>
          <Trans>Reset budget cache</Trans>
        </ButtonWithLoading>
      }
    />
  );
}

export function ResetSync() {
  const { t } = useTranslation();
  const [groupId] = useMetadataPref('groupId');
  const dispatch = useDispatch();

  const [resetting, setResetting] = useState(false);

  async function onResetSync() {
    setResetting(true);
    await dispatch(resetSync());
    setResetting(false);
  }

  if (!groupId) {
    return null;
  }

  return (
    <SettingsRow
      title={t('Sync')}
      description={
        <Trans>
          Reset sync will remove all local data used to track changes for
          syncing, and create a fresh sync ID on the server. This file on other
          devices will have to be re-downloaded to use the new sync ID. Use this
          if there is a problem with syncing and you want to start fresh. This
          can also improve performance on large budgets.
        </Trans>
      }
      control={
        <ButtonWithLoading isLoading={resetting} onPress={onResetSync}>
          <Trans>Reset sync</Trans>
        </ButtonWithLoading>
      }
    />
  );
}

export function ResetTransactionColumnWidths() {
  const { t } = useTranslation();
  const [, , removeColumnWidths] = useLocalPref('transactions.columnWidths');
  const [isResetting, setIsResetting] = useState(false);
  const [hasReset, setHasReset] = useState(false);

  async function onResetColumnWidths() {
    setIsResetting(true);
    setHasReset(false);

    removeColumnWidths();
    await new Promise(resolve => setTimeout(resolve, 300));

    setHasReset(true);
    setIsResetting(false);
  }

  return (
    <SettingsRow
      title={t('Transaction columns')}
      description={
        <Trans>
          <span>Reset columns</span> restores the default transaction column
          widths.
        </Trans>
      }
      control={
        <View
          style={{
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '0.5em',
          }}
        >
          <ButtonWithLoading
            isLoading={isResetting}
            onPress={onResetColumnWidths}
          >
            <Trans>Reset columns</Trans>
          </ButtonWithLoading>
          {hasReset && (
            <Paragraph style={{ color: theme.noticeTextLight }}>
              <Trans>Transaction column widths reset.</Trans>
            </Paragraph>
          )}
        </View>
      }
    />
  );
}
