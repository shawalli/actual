// fork: people (fork-only file)
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Input } from '@actual-app/components/input';
import { SpaceBetween } from '@actual-app/components/space-between';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import {
  generateHandle,
  isValidHandle,
  normalizeHandle,
} from '@actual-app/core/shared/people';
import type { PersonEntity } from '@actual-app/core/types/models';

import { PeopleMultiAutocomplete } from '#components/autocomplete/PeopleMultiAutocomplete';
import { useConvertToFamilyMutation } from '#people';

import { LabeledInput } from './LegacyReview';

type NewMember = {
  key: number;
  firstName: string;
  lastName: string;
  handle: string;
};

/**
 * Turns a legacy handle (say a couple's `@joejanesmith`) into a family: a
 * family name, a handle (keep the current one, pick a suggestion, or type one)
 * and members, who can be existing people or new ones.
 */
export function FamilyReviewForm({
  row,
  people,
}: {
  row: PersonEntity;
  people: PersonEntity[];
}) {
  const { t } = useTranslation();
  const [familyName, setFamilyName] = useState(row.lastName ?? '');
  const [choice, setChoice] = useState<'keep' | 'suggested' | 'custom'>('keep');
  const [suggested, setSuggested] = useState('');
  const [custom, setCustom] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [newMembers, setNewMembers] = useState<NewMember[]>([]);
  const [nextKey, setNextKey] = useState(0);
  const [options, setOptions] = useState<string[]>([]);
  const { mutate: convert, isPending } = useConvertToFamilyMutation();

  // A string, so the effect below only reruns when the first names change
  const firstNamesKey = newMembers
    .map(member => member.firstName.trim())
    .filter(Boolean)
    .join('\n');

  // Free handles for this family, with this row's own handle not counting
  // as taken. They follow the family name and the members.
  useEffect(() => {
    if (!familyName.trim()) {
      setOptions([]);
      return;
    }
    let cancelled = false;
    void send('families-suggest-handles', {
      lastName: familyName.trim(),
      memberIds,
      memberFirstNames: firstNamesKey ? firstNamesKey.split('\n') : [],
      exceptId: row.id,
    }).then(result => {
      if (!cancelled) setOptions(result);
    });
    return () => {
      cancelled = true;
    };
  }, [familyName, memberIds, firstNamesKey, row.id]);

  const chosenHandle =
    choice === 'keep'
      ? row.handle
      : choice === 'suggested'
        ? suggested
        : custom.trim().replace(/^@+/, '');
  const handleOk = !!chosenHandle && isValidHandle(chosenHandle);
  const membersOk = newMembers.every(
    member => member.firstName.trim() || member.lastName.trim(),
  );

  // A new member's handle, typed or generated from the names, must be free. It
  // can't match anyone else, the new family's handle, or another new member.
  const takenHandles = new Set(
    people
      .filter(person => person.id !== row.id)
      .map(person => normalizeHandle(person.handle)),
  );
  takenHandles.add(normalizeHandle(chosenHandle));
  const memberHandleOf = (member: NewMember) =>
    member.handle.trim().replace(/^@+/, '') ||
    generateHandle(
      member.firstName.trim(),
      member.lastName.trim() || familyName.trim(),
    );
  const clashes = new Map<number, string>();
  for (const member of newMembers) {
    const handle = memberHandleOf(member);
    if (!handle) continue;
    if (takenHandles.has(normalizeHandle(handle))) {
      clashes.set(member.key, handle);
    }
    takenHandles.add(normalizeHandle(handle));
  }
  const canConvert =
    !!familyName.trim() && handleOk && membersOk && clashes.size === 0;

  const updateMember = (key: number, patch: Partial<NewMember>) =>
    setNewMembers(members =>
      members.map(member =>
        member.key === key ? { ...member, ...patch } : member,
      ),
    );

  const radio = (value: typeof choice, label: ReactNode, disabled = false) => (
    <label
      style={{
        display: 'flex',
        gap: 6,
        alignItems: 'center',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <input
        type="radio"
        name={`handle-${row.id}`}
        checked={choice === value}
        disabled={disabled}
        onChange={() => setChoice(value)}
      />
      {label}
    </label>
  );

  return (
    <View style={{ gap: 14 }}>
      <LabeledInput
        label={t('Family name')}
        value={familyName}
        onChange={setFamilyName}
      />

      <View style={{ gap: 6 }}>
        <Text style={{ fontWeight: 500 }}>
          <Trans>Handle</Trans>
        </Text>
        {radio('keep', t('Keep @{{handle}}', { handle: row.handle }))}
        {options.map(option => (
          <label
            key={option}
            style={{ display: 'flex', gap: 6, alignItems: 'center' }}
          >
            <input
              type="radio"
              name={`handle-${row.id}`}
              checked={choice === 'suggested' && suggested === option}
              onChange={() => {
                setChoice('suggested');
                setSuggested(option);
              }}
            />
            @{option}
          </label>
        ))}
        <SpaceBetween gap={6} style={{ alignItems: 'center' }}>
          {radio('custom', t('Other:'))}
          <Input
            value={custom}
            aria-label={t('Custom handle')}
            placeholder="@"
            onFocus={() => setChoice('custom')}
            onChange={e => {
              setCustom(e.target.value);
              setChoice('custom');
            }}
          />
        </SpaceBetween>
        {choice === 'custom' && !!custom.trim() && !handleOk && (
          <Text style={{ color: theme.errorText }}>
            <Trans>
              Handles can use letters, numbers, hyphens and periods.
            </Trans>
          </Text>
        )}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={{ fontWeight: 500 }}>
          <Trans>Members</Trans>
        </Text>
        <PeopleMultiAutocomplete
          closeOnSelect
          value={memberIds}
          setValue={setMemberIds}
          // Not the row being converted, and no families as members
          people={people.filter(person => person.id !== row.id)}
          inputProps={{
            placeholder: t('Choose existing people'),
            'aria-label': t('Choose existing people'),
          }}
        />
        {newMembers.map(member => (
          <View key={member.key} style={{ gap: 4 }}>
            <SpaceBetween gap={8} style={{ alignItems: 'flex-end' }}>
              <LabeledInput
                label={t('First name')}
                value={member.firstName}
                onChange={firstName => updateMember(member.key, { firstName })}
              />
              <LabeledInput
                label={t('Last name')}
                value={member.lastName}
                placeholder={familyName}
                onChange={lastName => updateMember(member.key, { lastName })}
              />
              <LabeledInput
                label={t('Handle (optional)')}
                value={member.handle}
                onChange={handle => updateMember(member.key, { handle })}
              />
              <Button
                variant="bare"
                onPress={() =>
                  setNewMembers(members =>
                    members.filter(m => m.key !== member.key),
                  )
                }
              >
                <Trans>Remove</Trans>
              </Button>
            </SpaceBetween>
            {clashes.has(member.key) && (
              <Text style={{ color: theme.errorText }}>
                <Trans>
                  @{{ handle: clashes.get(member.key) }} is already taken.
                  Choose that person above, or enter a different handle.
                </Trans>
              </Text>
            )}
          </View>
        ))}
        <View style={{ alignItems: 'flex-start' }}>
          <Button
            onPress={() => {
              setNewMembers([
                ...newMembers,
                { key: nextKey, firstName: '', lastName: '', handle: '' },
              ]);
              setNextKey(nextKey + 1);
            }}
          >
            <Trans>Add a new person</Trans>
          </Button>
        </View>
      </View>

      <View style={{ alignItems: 'flex-start' }}>
        <Button
          variant="primary"
          isDisabled={!canConvert || isPending}
          onPress={() =>
            convert({
              id: row.id,
              lastName: familyName.trim(),
              // Leaving it out keeps the handle that's in the notes
              handle: choice === 'keep' ? undefined : chosenHandle,
              memberIds,
              members: newMembers.map(member => ({
                firstName: member.firstName.trim(),
                lastName: member.lastName.trim() || undefined,
                handle: member.handle.trim().replace(/^@+/, '') || undefined,
              })),
            })
          }
        >
          <Trans>Save as a family</Trans>
        </Button>
      </View>
    </View>
  );
}
