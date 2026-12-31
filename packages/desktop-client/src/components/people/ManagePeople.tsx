// fork: people (fork-only file)
import React, { useEffect, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgAdd } from '@actual-app/components/icons/v1';
import {
  SvgSearchAlternate,
  SvgViewHide,
  SvgViewShow,
} from '@actual-app/components/icons/v2';
import { SpaceBetween } from '@actual-app/components/space-between';
import { styles } from '@actual-app/components/styles';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { listen } from '@actual-app/core/platform/client/connection';
import { getNormalisedString } from '@actual-app/core/shared/normalisation';
import { normalizeHandle } from '@actual-app/core/shared/people';

import { EmptyMessage } from '#components/common/EmptyMessage';
import { ManagePage } from '#components/common/ManagePage';
import { PageMenuButton } from '#components/common/PageMenuButton';
import { Search } from '#components/common/Search';
import { useTableNavigator } from '#components/table';
import { usePeople } from '#hooks/usePeople';
import { SelectedProvider, useSelected } from '#hooks/useSelected';
import { useDiscoverPeopleMutation } from '#people';

import { LegacyReview } from './LegacyReview';
import { PeopleHeader } from './PeopleHeader';
import { PeopleList } from './PeopleList';
import { PersonCreationRow } from './PersonCreationRow';
import { SelectedPeopleButton } from './SelectedPeopleButton';

type Tab = 'people' | 'families' | 'review';

const PERSON_FIELDS = [
  'select',
  'first',
  'last',
  'handle',
  'color',
  'description',
];
const FAMILY_FIELDS = [
  'select',
  'last',
  'handle',
  'members',
  'color',
  'description',
];

export function ManagePeople() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('people');
  const [filter, setFilter] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [hoveredId, setHoveredId] = useState<string>();
  const [create, setCreate] = useState(false);
  const { data: all = [], refetch } = usePeople();
  const { mutate: discoverPeople } = useDiscoverPeopleMutation();

  useEffect(() => listen('undo-event', () => refetch({ cancelRefetch: true })));

  const legacyCount = all.filter(person => person.legacy).length;
  // The review tab disappears once nothing is left to review
  const activeTab: Tab = tab === 'review' && legacyCount === 0 ? 'people' : tab;
  const kind = activeTab === 'families' ? 'family' : 'person';

  const rows = useMemo(() => {
    const needle = getNormalisedString(filter);
    return all.filter(person => {
      if (person.kind !== kind) return false;
      if (person.hidden && !showHidden) return false;
      if (!needle) return true;
      return [
        person.handle,
        person.firstName,
        person.lastName,
        person.description,
      ]
        .filter(Boolean)
        .some(
          value =>
            getNormalisedString(value ?? '').includes(needle) ||
            normalizeHandle(value ?? '').includes(normalizeHandle(filter)),
        );
    });
  }, [all, kind, filter, showHidden]);

  const selectedInst = useSelected('manage-people', rows, []);
  const tableNavigator = useTableNavigator(
    rows,
    kind === 'family' ? FAMILY_FIELDS : PERSON_FIELDS,
  );

  const tabButton = (name: Tab, label: string) => (
    <Button
      variant={activeTab === name ? 'primary' : 'normal'}
      onPress={() => {
        // A selection only makes sense on the tab it was made on
        selectedInst.dispatch({ type: 'select-none' });
        setTab(name);
        setCreate(false);
      }}
    >
      {label}
    </Button>
  );

  return (
    <SelectedProvider instance={selectedInst}>
      <ManagePage
        actions={
          <SpaceBetween gap={spacing.sm}>
            {activeTab !== 'review' && (
              <Button variant="primary" onPress={() => setCreate(true)}>
                <SvgAdd
                  width={10}
                  height={10}
                  style={{ marginRight: spacing.xs }}
                />
                {activeTab === 'families' ? (
                  <Trans>Add new family</Trans>
                ) : (
                  <Trans>Add new person</Trans>
                )}
              </Button>
            )}
            {tabButton('people', t('People'))}
            {tabButton('families', t('Families'))}
            {legacyCount > 0 &&
              tabButton(
                'review',
                t('Review ({{count}})', { count: legacyCount }),
              )}
          </SpaceBetween>
        }
        search={
          activeTab === 'review' ? undefined : (
            <Search
              placeholder={
                activeTab === 'families'
                  ? t('Filter families…')
                  : t('Filter people…')
              }
              width="100%"
              value={filter}
              onChange={setFilter}
            />
          )
        }
        selection={
          activeTab === 'review' ? undefined : (
            <SelectedPeopleButton
              kind={kind}
              onRename={id => tableNavigator.onEdit(id, 'handle')}
            />
          )
        }
        menu={
          <PageMenuButton<'toggle-hidden' | 'discover'>
            items={[
              showHidden
                ? {
                    name: 'toggle-hidden',
                    text: t("Don't show hidden people"),
                    icon: SvgViewHide,
                  }
                : {
                    name: 'toggle-hidden',
                    text: t('Show hidden people'),
                    icon: SvgViewShow,
                  },
              {
                name: 'discover',
                text: t('Discover new people'),
                icon: SvgSearchAlternate,
              },
            ]}
            onMenuSelect={name => {
              if (name === 'toggle-hidden') setShowHidden(!showHidden);
              else discoverPeople();
            }}
          />
        }
      >
        {activeTab === 'review' ? (
          <LegacyReview />
        ) : (
          <View style={styles.tableContainer}>
            <PeopleHeader kind={kind} />
            {create && (
              <PersonCreationRow
                kind={kind}
                people={all}
                onClose={() => setCreate(false)}
              />
            )}
            {rows.length ? (
              <PeopleList
                navigator={tableNavigator}
                people={rows}
                kind={kind}
                hoveredId={hoveredId}
                onHover={id => setHoveredId(id ?? undefined)}
              />
            ) : (
              <EmptyMessage>
                {activeTab === 'families' ? (
                  <Trans>No families</Trans>
                ) : (
                  <Trans>No people</Trans>
                )}
              </EmptyMessage>
            )}
          </View>
        )}
      </ManagePage>
    </SelectedProvider>
  );
}
