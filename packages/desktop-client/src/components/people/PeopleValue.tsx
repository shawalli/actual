// fork: people-tags (fork-only file)
import React from 'react';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';

import { usePeople } from '#hooks/usePeople';

export function isPeopleOp(op: unknown): op is 'hasPeople' | 'hasFamilies' {
  return op === 'hasPeople' || op === 'hasFamilies';
}

type PeopleValueProps = {
  /** Person or family ids, as saved in the rule or filter. */
  value: unknown;
  style?: CSSProperties;
};

/**
 * Shows the people or families a `hasPeople` / `hasFamilies` condition holds
 * by name, not by id. An id that no longer resolves shows as "Deleted".
 */
export function PeopleValue({ value, style }: PeopleValueProps) {
  const { t } = useTranslation();
  const { data: people = [] } = usePeople();
  const ids = Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];

  if (ids.length === 0) {
    return (
      <Text style={{ color: theme.pageTextPositive, ...style }}>
        {t('(empty)')}
      </Text>
    );
  }

  const names = ids.map(id => {
    const person = people.find(p => p.id === id);
    if (!person) return t('Deleted');
    if (person.kind === 'family') {
      return person.lastName || `@${person.handle}`;
    }
    return (
      [person.firstName, person.lastName].filter(Boolean).join(' ') ||
      `@${person.handle}`
    );
  });

  return (
    <Text style={{ color: theme.pageTextPositive, ...style }}>
      {names.join(', ')}
    </Text>
  );
}
