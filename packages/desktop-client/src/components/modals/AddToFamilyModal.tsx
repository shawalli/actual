// fork: people (fork-only file)
import React, { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Input } from '@actual-app/components/input';
import { Paragraph } from '@actual-app/components/paragraph';
import { Select } from '@actual-app/components/select';
import { SpaceBetween } from '@actual-app/components/space-between';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import {
  generateFamilyHandle,
  isValidHandle,
  normalizeHandle,
} from '@actual-app/core/shared/people';
import type { PersonEntity } from '@actual-app/core/types/models';

import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { usePeople } from '#hooks/usePeople';
import { usePersonCSS } from '#hooks/usePersonCSS';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { DesktopPersonNotes } from '#notes/DesktopPersonNotes';
import { useMoveToFamilyMutation } from '#people';

type AddToFamilyModalProps = Extract<
  ModalType,
  { name: 'people-add-to-family' }
>['options'];

const personName = (person: PersonEntity) =>
  [person.firstName, person.lastName].filter(Boolean).join(' ') ||
  `@${person.handle}`;
const familyName = (family: PersonEntity) =>
  family.lastName || `@${family.handle}`;

/**
 * Adds the selected people to an existing family or a new one. A person who
 * is already in another family is moved: they leave it. That is confirmed
 * first, since it changes the other family.
 */
export function AddToFamilyModal({
  personIds: initialPersonIds,
  onDone,
  onRemove,
}: AddToFamilyModalProps) {
  const { t } = useTranslation();
  const getPersonCSS = usePersonCSS();
  const { data: people = [] } = usePeople();
  const { mutate: moveToFamily, isPending } = useMoveToFamilyMutation();

  const families = people.filter(
    person => person.kind === 'family' && !person.hidden,
  );
  // Starts as the selection; the pills' x buttons take people out of it
  const [personIds, setPersonIds] = useState(initialPersonIds);
  const selected = personIds
    .map(id => people.find(person => person.id === id))
    .filter(person => person != null);

  const [target, setTarget] = useState<'existing' | 'new'>(
    families.length > 0 ? 'existing' : 'new',
  );
  const [familyId, setFamilyId] = useState(families[0]?.id ?? '');
  const [newName, setNewName] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);

  const generated = generateFamilyHandle(newName);
  const handle = newHandle.trim().replace(/^@+/, '') || generated;
  const isTaken = (candidate: string) =>
    people.some(
      person => normalizeHandle(person.handle) === normalizeHandle(candidate),
    );
  const generatedTaken = !!generated && isTaken(generated);

  // A second "Smith" family can't take the default handle, so offer free ones
  useEffect(() => {
    if (target !== 'new' || !newName.trim() || !generatedTaken || newHandle) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    void send('families-suggest-handles', {
      lastName: newName.trim(),
      memberIds: personIds,
    }).then(options => {
      if (!cancelled) setSuggestions(options);
    });
    return () => {
      cancelled = true;
    };
  }, [target, newName, newHandle, generatedTaken, personIds]);

  // Who would leave a family: anyone in a family other than the one chosen
  const targetFamilyId = target === 'existing' ? familyId : null;
  const moving = selected
    .map(person => ({
      person,
      from: families.filter(
        family =>
          family.id !== targetFamilyId &&
          (family.memberIds ?? []).includes(person.id),
      ),
    }))
    .filter(({ from }) => from.length > 0);

  const alreadyIn =
    target === 'existing'
      ? selected.filter(person =>
          (families.find(f => f.id === familyId)?.memberIds ?? []).includes(
            person.id,
          ),
        )
      : [];

  const canSubmit =
    selected.length > 0 &&
    (target === 'existing'
      ? !!familyId
      : !!newName.trim() && isValidHandle(handle) && !isTaken(handle));

  function removePerson(id: string, close: () => void) {
    const rest = personIds.filter(personId => personId !== id);
    setPersonIds(rest);
    setConfirming(false);
    onRemove?.(id);
    // Nobody left to add
    if (rest.length === 0) close();
  }

  function submit(close: () => void) {
    moveToFamily(
      {
        personIds,
        ...(target === 'existing'
          ? { familyId }
          : {
              newFamily: {
                lastName: newName.trim(),
                handle: newHandle.trim() || undefined,
              },
            }),
      },
      {
        onSuccess: () => {
          onDone?.();
          close();
        },
      },
    );
  }

  return (
    <Modal name="people-add-to-family">
      {({ state }) => (
        <>
          <ModalHeader
            title={
              confirming
                ? t('Move {{count}} people?', { count: moving.length })
                : t('Add {{count}} people to a family', {
                    count: selected.length,
                  })
            }
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          <View style={{ lineHeight: 1.5, gap: 12 }}>
            {confirming ? (
              <>
                <Paragraph>
                  <Trans>
                    These people are already in a family. Adding them here takes
                    them out of it:
                  </Trans>
                </Paragraph>
                <View style={{ gap: 4 }}>
                  {moving.map(({ person, from }) => (
                    <Text key={person.id}>
                      {t('{{person}} is in {{families}}', {
                        person: personName(person),
                        families: from.map(familyName).join(', '),
                      })}
                    </Text>
                  ))}
                </View>
                <SpaceBetween
                  gap={10}
                  style={{ justifyContent: 'flex-end', marginTop: 6 }}
                >
                  <Button onPress={() => setConfirming(false)}>
                    <Trans>Back</Trans>
                  </Button>
                  <Button
                    variant="primary"
                    isDisabled={isPending}
                    onPress={() => submit(() => state.close())}
                  >
                    <Trans>Move</Trans>
                  </Button>
                </SpaceBetween>
              </>
            ) : (
              <>
                <SpaceBetween gap={8}>
                  {selected.map(person => (
                    <DesktopPersonNotes
                      key={person.id}
                      content={`@${person.handle}`}
                      handle={person.handle}
                      onRemove={() =>
                        removePerson(person.id, () => state.close())
                      }
                      separator=""
                    />
                  ))}
                </SpaceBetween>

                <SpaceBetween gap={8}>
                  <Button
                    variant={target === 'existing' ? 'primary' : 'normal'}
                    isDisabled={families.length === 0}
                    onPress={() => setTarget('existing')}
                  >
                    <Trans>Existing family</Trans>
                  </Button>
                  <Button
                    variant={target === 'new' ? 'primary' : 'normal'}
                    onPress={() => setTarget('new')}
                  >
                    <Trans>New family</Trans>
                  </Button>
                </SpaceBetween>

                {target === 'existing' ? (
                  <View style={{ gap: 4 }}>
                    <Select
                      aria-label={t('Family')}
                      options={families.map(
                        family =>
                          [
                            family.id,
                            `${familyName(family)} (@${family.handle})`,
                          ] as [string, string],
                      )}
                      value={familyId}
                      onChange={setFamilyId}
                    />
                    {alreadyIn.length > 0 && (
                      <Text style={{ color: theme.pageTextLight }}>
                        {t('{{count}} already in this family', {
                          count: alreadyIn.length,
                        })}
                      </Text>
                    )}
                  </View>
                ) : (
                  <View style={{ gap: 8 }}>
                    <View style={{ gap: 2 }}>
                      <Text
                        style={{ fontSize: 12, color: theme.tableTextLight }}
                      >
                        <Trans>Family name</Trans>
                      </Text>
                      <Input
                        value={newName}
                        aria-label={t('Family name')}
                        onChange={e => setNewName(e.target.value)}
                      />
                    </View>
                    <View style={{ gap: 2 }}>
                      <Text
                        style={{ fontSize: 12, color: theme.tableTextLight }}
                      >
                        <Trans>Handle</Trans>
                      </Text>
                      <Input
                        value={newHandle}
                        aria-label={t('Handle')}
                        placeholder={generated ? `@${generated}` : '@'}
                        onChange={e => setNewHandle(e.target.value)}
                      />
                    </View>
                    {generatedTaken && !newHandle && (
                      <View style={{ gap: 4 }}>
                        <Text style={{ color: theme.errorText }}>
                          {t(
                            '@{{handle}} is already taken. Pick another handle or type one.',
                            { handle: generated },
                          )}
                        </Text>
                        <SpaceBetween gap={6} wrap>
                          {suggestions.map(option => (
                            <Button
                              key={option}
                              variant="bare"
                              className={getPersonCSS(option)}
                              onPress={() => setNewHandle(option)}
                            >
                              @{option}
                            </Button>
                          ))}
                        </SpaceBetween>
                      </View>
                    )}
                    {!!newHandle.trim() &&
                      (!isValidHandle(handle) || isTaken(handle)) && (
                        <Text style={{ color: theme.errorText }}>
                          {isValidHandle(handle)
                            ? t('@{{handle}} is already taken.', { handle })
                            : t(
                                'Handles can use letters, numbers, hyphens and periods.',
                              )}
                        </Text>
                      )}
                  </View>
                )}

                <SpaceBetween
                  gap={10}
                  style={{ justifyContent: 'flex-end', marginTop: 6 }}
                >
                  <Button onPress={() => state.close()}>
                    <Trans>Cancel</Trans>
                  </Button>
                  <Button
                    variant="primary"
                    isDisabled={!canSubmit || isPending}
                    onPress={() => {
                      if (moving.length > 0) {
                        setConfirming(true);
                      } else {
                        submit(() => state.close());
                      }
                    }}
                  >
                    {moving.length > 0 ? (
                      <Trans>Continue</Trans>
                    ) : (
                      <Trans>Add</Trans>
                    )}
                  </Button>
                </SpaceBetween>
              </>
            )}
          </View>
        </>
      )}
    </Modal>
  );
}
