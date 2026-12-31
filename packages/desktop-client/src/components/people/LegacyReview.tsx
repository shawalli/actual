// fork: people (fork-only file)
import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Input } from '@actual-app/components/input';
import { SpaceBetween } from '@actual-app/components/space-between';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { PersonEntity } from '@actual-app/core/types/models';

import { usePeople } from '#hooks/usePeople';
import { usePersonCSS } from '#hooks/usePersonCSS';

import { FamilyReviewForm } from './FamilyReviewForm';
import { PersonReviewForm } from './PersonReviewForm';

/**
 * Walks through the handles found in existing notes that still need to be
 * resolved, one at a time, as a person or as a family. Resolving one opens the
 * next; "Skip" moves on without changing it.
 */
export function LegacyReview() {
  const { t } = useTranslation();
  const { data: people = [] } = usePeople();
  const [skipped, setSkipped] = useState<string[]>([]);

  const legacy = people.filter(person => person.legacy);
  const current = legacy.find(person => !skipped.includes(person.id));

  if (legacy.length === 0) {
    return (
      <Text style={{ color: theme.pageTextLight }}>
        <Trans>Nothing left to review.</Trans>
      </Text>
    );
  }

  if (!current) {
    return (
      <View style={{ gap: 10, alignItems: 'flex-start' }}>
        <Text>
          {t('You skipped {{count}} handles.', { count: legacy.length })}
        </Text>
        <Button variant="primary" onPress={() => setSkipped([])}>
          <Trans>Review them again</Trans>
        </Button>
      </View>
    );
  }

  return (
    <ReviewItem
      // A fresh form for every handle
      key={current.id}
      row={current}
      people={people}
      left={legacy.length}
      canSkip={legacy.length > 1}
      onSkip={() => setSkipped([...skipped, current.id])}
    />
  );
}

type ReviewItemProps = {
  row: PersonEntity;
  people: PersonEntity[];
  left: number;
  canSkip: boolean;
  onSkip: () => void;
};

function ReviewItem({ row, people, left, canSkip, onSkip }: ReviewItemProps) {
  const { t } = useTranslation();
  const getPersonCSS = usePersonCSS();
  const [kind, setKind] = useState<'person' | 'family'>('person');

  return (
    <View
      style={{
        gap: 14,
        padding: 16,
        maxWidth: 720,
        border: '1px solid ' + theme.tableBorder,
        borderRadius: 6,
        backgroundColor: theme.tableBackground,
      }}
    >
      <SpaceBetween gap={10} style={{ alignItems: 'center' }}>
        <Text style={{ fontWeight: 600 }}>
          <Trans>Who is</Trans>
        </Text>
        <span className={getPersonCSS(row.handle)}>@{row.handle}</span>
        <Text>?</Text>
        <View style={{ flex: 1 }} />
        <Text style={{ color: theme.pageTextLight }}>
          {t('{{count}} left', { count: left })}
        </Text>
        {canSkip && (
          <Button variant="bare" onPress={onSkip}>
            <Trans>Skip for now</Trans>
          </Button>
        )}
      </SpaceBetween>

      <SpaceBetween gap={8}>
        <Button
          variant={kind === 'person' ? 'primary' : 'normal'}
          onPress={() => setKind('person')}
        >
          <Trans>A person</Trans>
        </Button>
        <Button
          variant={kind === 'family' ? 'primary' : 'normal'}
          onPress={() => setKind('family')}
        >
          <Trans>A family</Trans>
        </Button>
      </SpaceBetween>

      {kind === 'person' ? (
        <PersonReviewForm row={row} />
      ) : (
        <FamilyReviewForm row={row} people={people} />
      )}
    </View>
  );
}

export function LabeledInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <View style={{ flex: 1, minWidth: 130, gap: 2 }}>
      <Text style={{ fontSize: 12, color: theme.tableTextLight }}>{label}</Text>
      <Input
        value={value}
        placeholder={placeholder}
        aria-label={label}
        onChange={e => onChange(e.target.value)}
      />
    </View>
  );
}
