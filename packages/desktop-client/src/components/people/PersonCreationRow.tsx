// fork: people (fork-only file)
import React, { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, Ref } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { ColorPicker } from '@actual-app/components/color-picker';
import { Input } from '@actual-app/components/input';
import { SpaceBetween } from '@actual-app/components/space-between';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import {
  generateFamilyHandle,
  generateHandle,
  isValidHandle,
  normalizeHandle,
} from '@actual-app/core/shared/people';
import type { PersonEntity } from '@actual-app/core/types/models';

import { PeopleMultiAutocomplete } from '#components/autocomplete/PeopleMultiAutocomplete';
import { usePersonCSS } from '#hooks/usePersonCSS';
import { useCreatePersonMutation } from '#people';

type PersonCreationRowProps = {
  kind: 'person' | 'family';
  people: PersonEntity[];
  onClose: () => void;
};

/** The form for adding a person or a family. */
export function PersonCreationRow({
  kind,
  people,
  onClose,
}: PersonCreationRowProps) {
  const { t } = useTranslation();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [handle, setHandle] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const getPersonCSS = usePersonCSS();
  const { mutate: createPerson } = useCreatePersonMutation();
  const firstInput = useRef<HTMLInputElement>(null);

  const generated =
    kind === 'family'
      ? generateFamilyHandle(lastName)
      : generateHandle(firstName, lastName);
  const effectiveHandle = handle.trim().replace(/^@+/, '') || generated;
  const isTaken = (candidate: string) =>
    people.some(
      person => normalizeHandle(person.handle) === normalizeHandle(candidate),
    );
  const generatedTaken = !!generated && isTaken(generated);

  // A second "Smith family" can't take the default handle, so offer free ones
  useEffect(() => {
    if (kind !== 'family' || !lastName.trim() || !generatedTaken || handle) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    void send('families-suggest-handles', {
      lastName: lastName.trim(),
      memberIds,
    }).then(options => {
      if (!cancelled) setSuggestions(options);
    });
    return () => {
      cancelled = true;
    };
  }, [kind, lastName, memberIds, generatedTaken, handle]);

  const hasName =
    kind === 'family'
      ? !!lastName.trim()
      : !!(firstName.trim() || lastName.trim());
  const isValid =
    hasName &&
    isValidHandle(effectiveHandle) &&
    !isTaken(effectiveHandle) &&
    (color === null || /^#[0-9a-fA-F]{6}$/.test(color));

  const onAdd = () => {
    if (!isValid) return;
    createPerson({
      kind,
      firstName: kind === 'person' ? firstName : undefined,
      lastName,
      handle: handle.trim() || undefined,
      color,
      description,
      memberIds: kind === 'family' ? memberIds : undefined,
    });
    setFirstName('');
    setLastName('');
    setHandle('');
    setDescription('');
    setColor(null);
    setMemberIds([]);
    firstInput.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') onClose();
    if (e.key === 'Enter') {
      e.preventDefault();
      onAdd();
    }
  };

  const field = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    placeholder?: string,
    ref?: Ref<HTMLInputElement>,
  ) => (
    <View style={{ flex: 1, minWidth: 130, gap: 2 }}>
      <Text style={{ fontSize: 12, color: theme.tableTextLight }}>{label}</Text>
      <Input
        ref={ref}
        value={value}
        placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        aria-label={label}
      />
    </View>
  );

  return (
    <View
      style={{
        padding: '10px 20px',
        gap: 10,
        backgroundColor: theme.tableBackground,
        borderBottom: '1px solid ' + theme.tableBorderHover,
      }}
      data-testid={kind === 'family' ? 'new-family' : 'new-person'}
    >
      <SpaceBetween gap={10} align="end" wrap>
        {kind === 'person' ? (
          <>
            {field(
              t('First name'),
              firstName,
              setFirstName,
              undefined,
              firstInput,
            )}
            {field(t('Last name'), lastName, setLastName)}
          </>
        ) : (
          field(t('Family name'), lastName, setLastName, undefined, firstInput)
        )}
        {field(
          t('Handle'),
          handle,
          setHandle,
          generated ? `@${generated}` : t('Generated from the name'),
        )}
        {field(t('Description'), description, setDescription)}
      </SpaceBetween>

      {kind === 'family' && (
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 12, color: theme.tableTextLight }}>
            <Trans>Members</Trans>
          </Text>
          <PeopleMultiAutocomplete
            closeOnSelect
            value={memberIds}
            setValue={setMemberIds}
            people={people}
            inputProps={{ placeholder: t('Choose members') }}
          />
        </View>
      )}

      {generatedTaken && !handle && (
        <View style={{ gap: 4 }}>
          <Text style={{ color: theme.errorText }}>
            {t(
              '@{{handle}} is already taken. Pick another handle or type one.',
              {
                handle: generated,
              },
            )}
          </Text>
          {suggestions.length > 0 && (
            <SpaceBetween gap={6} wrap>
              {suggestions.map(option => (
                <Button
                  key={option}
                  variant="bare"
                  className={getPersonCSS(option)}
                  onPress={() => setHandle(option)}
                >
                  @{option}
                </Button>
              ))}
            </SpaceBetween>
          )}
        </View>
      )}
      {!!handle.trim() && !isValidHandle(effectiveHandle) && (
        <Text style={{ color: theme.errorText }}>
          <Trans>Handles can use letters, numbers, hyphens and periods.</Trans>
        </Text>
      )}
      {!!handle.trim() &&
        isValidHandle(effectiveHandle) &&
        isTaken(effectiveHandle) && (
          <Text style={{ color: theme.errorText }}>
            {t('@{{handle}} is already taken.', { handle: effectiveHandle })}
          </Text>
        )}

      <SpaceBetween gap={10} style={{ alignItems: 'center' }}>
        <Trans>Choose Color:</Trans>
        <ColorPicker
          value={color ?? undefined}
          onChange={c => setColor(c.toString('hex'))}
        >
          <Button variant="bare" className={getPersonCSS('', { color })}>
            @{effectiveHandle}
          </Button>
        </ColorPicker>
        <View style={{ flex: 1 }} />
        <Button
          variant="normal"
          style={{ padding: '4px 10px' }}
          onPress={onClose}
          data-testid="close-button"
        >
          <Trans>Cancel</Trans>
        </Button>
        <Button
          variant="primary"
          style={{ padding: '4px 10px' }}
          onPress={onAdd}
          data-testid="add-button"
          isDisabled={!isValid}
        >
          <Trans>Add</Trans>
        </Button>
      </SpaceBetween>
    </View>
  );
}
