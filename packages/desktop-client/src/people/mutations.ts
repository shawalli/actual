// fork: people-tags (fork-only file)
import { useTranslation } from 'react-i18next';

import { send } from '@actual-app/core/platform/client/connection';
import type { Handlers } from '@actual-app/core/types/handlers';
import type { PersonEntity } from '@actual-app/core/types/models';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { v4 as uuidv4 } from 'uuid';

import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';

import { peopleQueries } from './queries';

/** A mutation that reloads the people list when it finishes, and says so when it fails. */
function usePeopleMutation<TVariables, TData>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  errorMessage: string,
) {
  const queryClient = useQueryClient();
  const dispatch = useDispatch();

  return useMutation({
    mutationFn,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: peopleQueries.lists() }),
    onError: error => {
      console.error(errorMessage, error);
      dispatch(
        addNotification({
          notification: {
            id: uuidv4(),
            type: 'error',
            message: errorMessage,
            pre: error.message,
          },
        }),
      );
    },
  });
}

type CreatePersonPayload = Parameters<Handlers['people-create']>[0];

export function useCreatePersonMutation() {
  const { t } = useTranslation();
  return usePeopleMutation(
    (payload: CreatePersonPayload) => send('people-create', payload),
    t('There was an error creating that. Please try again.'),
  );
}

type UpdatePersonPayload = Parameters<Handlers['people-update']>[0];

export function useUpdatePersonMutation() {
  const { t } = useTranslation();
  return usePeopleMutation(
    (payload: UpdatePersonPayload) => send('people-update', payload),
    t('There was an error updating that. Please try again.'),
  );
}

export function useRenamePersonMutation() {
  const { t } = useTranslation();
  return usePeopleMutation(
    ({ id, handle }: Pick<PersonEntity, 'id' | 'handle'>) =>
      send('people-rename', { id, handle }),
    t('There was an error renaming that tag. Please try again.'),
  );
}

export function useDeletePeopleMutation() {
  const { t } = useTranslation();
  return usePeopleMutation(
    ({ ids }: { ids: Array<PersonEntity['id']> }) =>
      send('people-delete-all', ids),
    t('There was an error deleting that. Please try again.'),
  );
}

export function useHidePeopleMutation() {
  const { t } = useTranslation();
  return usePeopleMutation(
    ({ ids }: { ids: Array<PersonEntity['id']> }) =>
      send('people-hide-all', ids),
    t('There was an error hiding that. Please try again.'),
  );
}

export function useUnhidePeopleMutation() {
  const { t } = useTranslation();
  return usePeopleMutation(
    ({ ids }: { ids: Array<PersonEntity['id']> }) =>
      send('people-unhide-all', ids),
    t('There was an error unhiding that. Please try again.'),
  );
}

export function useDiscoverPeopleMutation() {
  const { t } = useTranslation();
  return usePeopleMutation(
    () => send('people-discover'),
    t('There was an error looking for people in notes. Please try again.'),
  );
}

export function useSetFamilyMembersMutation() {
  const { t } = useTranslation();
  return usePeopleMutation(
    (payload: {
      familyId: PersonEntity['id'];
      personIds: Array<PersonEntity['id']>;
    }) => send('families-set-members', payload),
    t('There was an error changing the members. Please try again.'),
  );
}

type ConvertToFamilyPayload = Parameters<
  Handlers['people-convert-to-family']
>[0];

export function useConvertToFamilyMutation() {
  const { t } = useTranslation();
  return usePeopleMutation(
    (payload: ConvertToFamilyPayload) =>
      send('people-convert-to-family', payload),
    t('There was an error making that a family. Please try again.'),
  );
}

type MoveToFamilyPayload = Parameters<Handlers['families-move-members']>[0];

export function useMoveToFamilyMutation() {
  const { t } = useTranslation();
  return usePeopleMutation(
    (payload: MoveToFamilyPayload) => send('families-move-members', payload),
    t('There was an error moving them into the family. Please try again.'),
  );
}
