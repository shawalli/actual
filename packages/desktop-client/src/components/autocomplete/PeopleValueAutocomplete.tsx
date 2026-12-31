// fork: people-tags (fork-only file)
//
// Shared by the `hasPeople` and `hasFamilies` value editors. The matching and
// the cross-suggestions (a family's members in the people editor, a person's
// families in the families editor) come from `suggestPeopleValues`. This file
// only turns those into labels and ids.
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgRemove } from '@actual-app/components/icons/v2';
import { SpaceBetween } from '@actual-app/components/space-between';
import { theme } from '@actual-app/components/theme';
import type { View } from '@actual-app/components/view';
import { suggestPeopleValues } from '@actual-app/core/shared/people-suggestions';
import type { PeopleValueSuggestion } from '@actual-app/core/shared/people-suggestions';
import type { PersonEntity } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { usePeople } from '#hooks/usePeople';
import { usePersonCSS } from '#hooks/usePersonCSS';

import { Autocomplete } from './Autocomplete';

const ALL_MEMBERS_PREFIX = 'all-members:';
const NO_FAMILY_PREFIX = 'no-family:';

type PeopleValueItem = {
  id: string;
  name: string;
  suggestion?: PeopleValueSuggestion;
};

type PeopleValueAutocompleteProps = {
  mode: 'people' | 'families';
  /** Overrides the loaded people, for tests. */
  people?: PersonEntity[];
  value: string[];
  setValue: (value: string[]) => void;
  inputProps?: ComponentProps<typeof Autocomplete>['inputProps'];
  containerProps?: ComponentProps<typeof Autocomplete>['containerProps'];
  embedded?: boolean;
  closeOnBlur?: boolean;
  /** Close the list after each pick, so it doesn't cover what's below it. */
  closeOnSelect?: boolean;
};

function personName(person: PersonEntity) {
  const name = [person.firstName, person.lastName].filter(Boolean).join(' ');
  return name || `@${person.handle}`;
}

function familyName(family: PersonEntity) {
  return family.lastName || `@${family.handle}`;
}

export function PeopleValueAutocomplete({
  mode,
  people: peopleProp,
  value,
  setValue,
  inputProps,
  containerProps,
  embedded,
  closeOnBlur,
  closeOnSelect,
}: PeopleValueAutocompleteProps) {
  const { t } = useTranslation();
  const { data: loadedPeople = [] } = usePeople();
  const people = peopleProp ?? loadedPeople;
  const byId = new Map(people.map(person => [person.id, person]));
  const wantedKind = mode === 'people' ? 'person' : 'family';

  // Every row of the wanted kind, hidden ones included, so a selected value
  // always shows. What can be picked is decided by `filterSuggestions`.
  const baseItems: PeopleValueItem[] = people
    .filter(person => person.kind === wantedKind)
    .map(person => ({ id: person.id, name: `@${person.handle}` }));

  function toItem(
    suggestion: PeopleValueSuggestion,
  ): PeopleValueItem | null | undefined {
    const label = (id: string) => byId.get(id);
    switch (suggestion.type) {
      case 'person':
      case 'family': {
        const row = label(suggestion.id);
        return row && { id: row.id, name: `@${row.handle}`, suggestion };
      }
      case 'member': {
        const person = label(suggestion.id);
        const family = label(suggestion.familyId);
        return (
          person &&
          family && {
            id: person.id,
            name: t('{{person}}, {{family}} member', {
              person: personName(person),
              family: familyName(family),
            }),
            suggestion,
          }
        );
      }
      case 'all-members': {
        const family = label(suggestion.familyId);
        return (
          family && {
            id: `${ALL_MEMBERS_PREFIX}${family.id}`,
            name: t('Add all {{family}} members', {
              family: familyName(family),
            }),
            suggestion,
          }
        );
      }
      case 'family-of': {
        const family = label(suggestion.id);
        const person = label(suggestion.personId);
        return (
          family &&
          person && {
            id: family.id,
            name: t('{{family}}, via {{person}}', {
              family: familyName(family),
              person: personName(person),
            }),
            suggestion,
          }
        );
      }
      case 'no-family': {
        const person = label(suggestion.personId);
        return (
          person && {
            id: `${NO_FAMILY_PREFIX}${person.id}`,
            name: t("{{person}} isn't in a family", {
              person: personName(person),
            }),
            suggestion,
          }
        );
      }
      default:
        return null;
    }
  }

  function filterSuggestions(items: PeopleValueItem[], query: string) {
    const selected = new Set(value);
    const visible = people.filter(person => !person.hidden);
    // Only the base items the Autocomplete passes in are still pickable, which
    // keeps already selected values out of the list.
    const pickable = new Set(items.map(item => item.id));
    const result: PeopleValueItem[] = [];
    for (const suggestion of suggestPeopleValues(query, visible, mode)) {
      const item = toItem(suggestion);
      if (!item || selected.has(item.id)) continue;
      if (
        suggestion.type === 'all-members' &&
        suggestion.ids.every(id => selected.has(id))
      ) {
        continue;
      }
      const isSynthetic =
        suggestion.type === 'all-members' || suggestion.type === 'no-family';
      if (!isSynthetic && !pickable.has(item.id)) continue;
      result.push(item);
    }
    return result;
  }

  function onSelect(ids: string[]) {
    const next: string[] = [];
    for (const id of ids) {
      if (id.startsWith(NO_FAMILY_PREFIX)) continue;
      if (id.startsWith(ALL_MEMBERS_PREFIX)) {
        const family = byId.get(id.slice(ALL_MEMBERS_PREFIX.length));
        next.push(...(family?.memberIds ?? []));
      } else {
        next.push(id);
      }
    }
    setValue([...new Set(next)]);
  }

  return (
    <Autocomplete<PeopleValueItem>
      value={value}
      embedded={embedded}
      closeOnBlur={closeOnBlur}
      closeOnSelect={closeOnSelect}
      containerProps={containerProps}
      strict
      type="multi"
      onSelect={onSelect}
      suggestions={baseItems}
      filterSuggestions={filterSuggestions}
      renderItems={(items, getItemProps, highlightedIndex) => (
        <PeopleValueList
          items={items}
          getItemProps={getItemProps}
          highlightedIndex={highlightedIndex}
        />
      )}
      renderMultiItem={PeopleValueMultiItem}
      inputProps={{
        placeholder:
          mode === 'people' ? t('Choose people') : t('Choose families'),
        ...inputProps,
      }}
    />
  );
}

function PeopleValueList({
  items,
  getItemProps,
  highlightedIndex,
}: {
  items: PeopleValueItem[];
  getItemProps: (arg: { item: PeopleValueItem }) => ComponentProps<typeof View>;
  highlightedIndex: number;
}) {
  const getPersonCSS = usePersonCSS({ ellipsis: true });
  return (
    <div>
      {items.map((item, index) => {
        const isChip =
          item.suggestion?.type === 'person' ||
          item.suggestion?.type === 'family' ||
          !item.suggestion;
        const isDisabled = item.suggestion?.type === 'no-family';
        return (
          <div
            key={item.id}
            {...getItemProps({ item })}
            // oxlint-disable-next-line jsx_a11y/prefer-tag-over-role
            role="button"
            aria-disabled={isDisabled || undefined}
            className={css({
              unset: 'all',
              cursor: isDisabled ? 'default' : 'pointer',
              padding: '4px 6px 1px 6px',
              opacity: isDisabled ? 0.6 : undefined,
              fontStyle: isDisabled ? 'italic' : undefined,
              backgroundColor:
                highlightedIndex === index
                  ? theme.menuAutoCompleteBackgroundHover
                  : undefined,
            })}
          >
            {isChip ? (
              <div className={getPersonCSS(item.name.slice(1))}>
                {item.name}
              </div>
            ) : (
              item.name
            )}
          </div>
        );
      })}
    </div>
  );
}

function PeopleValueMultiItem({
  name,
  onRemove,
}: {
  name: string;
  onRemove: () => unknown;
}) {
  const getPersonCSS = usePersonCSS({ ellipsis: true });
  return (
    <Button
      variant="bare"
      onClick={onRemove}
      className={getPersonCSS(name.replace(/^@/, ''))}
      style={{ margin: 1, maxWidth: 'calc(100% - 2px)' }}
    >
      <SpaceBetween direction="horizontal" gap={3} wrap={false} align="center">
        <span>{name}</span>
        <SvgRemove height={8} width={8} color={theme.buttonPrimaryText} />
      </SpaceBetween>
    </Button>
  );
}
