// fork: people-reports (fork-only file)
//
// Picks which people or families a custom report's Person or Family
// dimension shows. Modelled on TagScopeSelector. An empty pick means all.
import { useRef, useState } from 'react';
import { Form } from 'react-aria-components';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Popover } from '@actual-app/components/popover';
import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';
import type {
  CustomReportPeopleScope,
  PersonEntity,
} from '@actual-app/core/types/models';

import { PeopleValueAutocomplete } from '#components/autocomplete/PeopleValueAutocomplete';

import {
  normalizePeopleScope,
  resolvePeopleScope,
} from './spreadsheets/peopleDimensions';

type PeopleScopeSelectorProps = {
  kind: PersonEntity['kind'];
  people: PersonEntity[];
  scope: CustomReportPeopleScope | undefined;
  onChange: (scope: CustomReportPeopleScope) => void;
};

export function PeopleScopeSelector({
  kind,
  people,
  scope,
  onChange,
}: PeopleScopeSelectorProps) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [draftIds, setDraftIds] = useState<string[]>([]);
  const normalizedScope = normalizePeopleScope(scope);
  const visible = people.filter(
    person => person.kind === kind && !person.hidden,
  );
  const selected = resolvePeopleScope(people, kind, normalizedScope);
  const originalIds =
    normalizedScope.mode === 'all' ? [] : normalizedScope.personIds;

  const summary =
    normalizedScope.mode === 'all'
      ? kind === 'person'
        ? t('All people')
        : t('All families')
      : selected.length === 1
        ? `@${selected[0].handle}`
        : kind === 'person'
          ? t('{{count}} people', { count: selected.length })
          : t('{{count}} families', { count: selected.length });

  function openSelector() {
    setDraftIds(originalIds);
    setIsOpen(true);
  }

  function applyScope() {
    setIsOpen(false);
    if (
      originalIds.length === draftIds.length &&
      originalIds.every(id => draftIds.includes(id))
    ) {
      return;
    }

    // Keep the order they were picked in: it's the order of the bars
    const visibleIds = new Set(visible.map(person => person.id));
    const selectedIds = draftIds.filter(id => visibleIds.has(id));
    const isAll = selectedIds.length === 0;
    if (isAll && normalizedScope.mode === 'all') return;

    onChange(
      isAll ? { mode: 'all' } : { mode: 'selected', personIds: selectedIds },
    );
  }

  return (
    <>
      <Button
        ref={triggerRef}
        onPress={openSelector}
        aria-label={
          kind === 'person'
            ? t('People scope: {{scope}}', { scope: summary })
            : t('Family scope: {{scope}}', { scope: summary })
        }
        style={{ minWidth: 0, maxWidth: 160 }}
      >
        <Text
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {summary}
        </Text>
      </Button>
      <Popover
        triggerRef={triggerRef}
        placement="bottom start"
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        style={{ width: 280, padding: 10 }}
      >
        <Form
          data-testid="people-scope-popover"
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          onSubmit={event => {
            event.preventDefault();
            applyScope();
          }}
        >
          <Text>
            {kind === 'person' ? (
              <Trans>Leave empty to include all people.</Trans>
            ) : (
              <Trans>Leave empty to include all families.</Trans>
            )}
          </Text>
          <PeopleValueAutocomplete
            mode={kind === 'person' ? 'people' : 'families'}
            people={people}
            value={draftIds}
            setValue={setDraftIds}
            embedded
            closeOnBlur={false}
            containerProps={{
              style: {
                flexDirection: 'column',
                maxHeight: 240,
                overflowY: 'auto',
              },
            }}
            inputProps={{
              autoFocus: true,
              placeholder:
                kind === 'person' ? t('Search people') : t('Search families'),
              'aria-label':
                kind === 'person' ? t('Search people') : t('Search families'),
            }}
          />
          <View style={{ marginTop: 7, alignItems: 'flex-end' }}>
            <Button variant="primary" type="submit">
              <Trans>Apply</Trans>
            </Button>
          </View>
        </Form>
      </Popover>
    </>
  );
}
