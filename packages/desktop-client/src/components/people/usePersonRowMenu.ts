// fork: people (fork-only file)
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import type { PersonEntity } from '@actual-app/core/types/models';

import { useAddToFamily } from '#hooks/useAddToFamily';
import { useContextMenu } from '#hooks/useContextMenu';
import { useNavigate } from '#hooks/useNavigate';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';
import {
  useDeletePeopleMutation,
  useHidePeopleMutation,
  useUnhidePeopleMutation,
} from '#people';

/**
 * The right-click menu shared by person and family rows, and the "view
 * transactions" action, which opens the account view filtered to the row.
 */
export function usePersonRowMenu(
  person: PersonEntity,
  triggerRef: RefObject<HTMLElement | null>,
  onEdit: (id: string | null, field?: string) => void,
) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const selectedIds = useSelectedItems();
  const dispatchSelected = useSelectedDispatch();
  const addToFamily = useAddToFamily();
  const { mutate: deletePeople } = useDeletePeopleMutation();
  const { mutate: hidePeople } = useHidePeopleMutation();
  const { mutate: unhidePeople } = useUnhidePeopleMutation();

  const onShowActivity = () => {
    const filterConditions = [
      {
        field: 'notes',
        op: person.kind === 'family' ? 'hasFamilies' : 'hasPeople',
        value: [person.id],
        type: 'string',
      },
    ];
    void navigate('/accounts', {
      state: { goBack: true, filterConditions },
    });
  };

  // Right-clicking a selected row acts on the whole selection; any other row
  // acts on itself. Renaming edits one row, so it's only offered for one.
  const contextActionIds = selectedIds.has(person.id)
    ? Array.from(selectedIds)
    : [person.id];
  const isSingleAction = contextActionIds.length === 1;

  useContextMenu({
    triggerRef,
    items: [
      isSingleAction && {
        name: 'rename',
        text: t('Rename handle'),
        onClick: () => onEdit(person.id, 'handle'),
      },
      // Only people can join a family, so a family row doesn't get this
      person.kind === 'person' && {
        name: 'add-to-family',
        text: t('Add to family…'),
        onClick: () =>
          addToFamily(contextActionIds, {
            onDone: () => dispatchSelected({ type: 'select-none' }),
            // 'select' toggles, so only touch people who are in the selection
            onRemove: id => {
              if (selectedIds.has(id)) dispatchSelected({ type: 'select', id });
            },
          }),
      },
      {
        name: 'delete',
        text: t('Delete'),
        onClick: () => deletePeople({ ids: contextActionIds }),
      },
      person.hidden
        ? {
            name: 'unhide',
            text: t('Unhide'),
            onClick: () => unhidePeople({ ids: contextActionIds }),
          }
        : {
            name: 'hide',
            text: t('Hide'),
            onClick: () => hidePeople({ ids: contextActionIds }),
          },
    ],
  });

  return { onShowActivity };
}
