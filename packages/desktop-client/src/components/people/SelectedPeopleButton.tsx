// fork: people (fork-only file)
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';

import type { MenuItemObject } from '@actual-app/components/menu';
import type { PersonEntity } from '@actual-app/core/types/models';

import { SelectedItemsButton } from '#components/table';
import { useAddToFamily } from '#hooks/useAddToFamily';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';
import {
  useDeletePeopleMutation,
  useHidePeopleMutation,
  useUnhidePeopleMutation,
} from '#people';

type Actions = 'rename-handle' | 'add-to-family' | 'delete' | 'hide' | 'unhide';

type SelectedPeopleButtonProps = {
  kind: 'person' | 'family';
  onRename: (id: PersonEntity['id']) => void;
};

/** The "N People" / "N Families" menu for the rows selected in the People pane. */
export function SelectedPeopleButton({
  kind,
  onRename,
}: SelectedPeopleButtonProps) {
  const dispatch = useSelectedDispatch();
  const { t } = useTranslation();
  const selectedItems = useSelectedItems();
  const { mutate: deletePeople } = useDeletePeopleMutation();
  const { mutate: hidePeople } = useHidePeopleMutation();
  const { mutate: unhidePeople } = useUnhidePeopleMutation();
  const addToFamily = useAddToFamily();

  function handleDelete(ids: string[]) {
    deletePeople(
      { ids },
      { onSuccess: () => dispatch({ type: 'select-none' }) },
    );
  }

  // The closing menu restores focus to its trigger, so clear the selection
  // (which unmounts this button) and open the editor once that has settled
  function startRename(id: PersonEntity['id']) {
    dispatch({ type: 'select-none' });
    requestAnimationFrame(() => onRename(id));
  }

  function handleSelect(name: Actions, ids: string[]) {
    if (name === 'rename-handle') {
      startRename(ids[0]);
    } else if (name === 'add-to-family') {
      addToFamily(ids, {
        onDone: () => dispatch({ type: 'select-none' }),
        onRemove: id => dispatch({ type: 'select', id }),
      });
    } else if (name === 'delete') {
      handleDelete(ids);
    } else if (name === 'hide') {
      hidePeople({ ids: [...ids] });
    } else if (name === 'unhide') {
      unhidePeople({ ids: [...ids] });
    } else {
      console.error('Unhandled action', name);
    }
  }

  const enabled = !!selectedItems.size;
  // Renaming edits a single row, so it is only offered for one selection
  const isSingleSelection = selectedItems.size === 1;
  useHotkeys('r', () => startRename([...selectedItems][0]), {
    enabled: isSingleSelection,
  });
  useHotkeys(
    'f',
    () =>
      addToFamily([...selectedItems], {
        onDone: () => dispatch({ type: 'select-none' }),
        onRemove: id => dispatch({ type: 'select', id }),
      }),
    { enabled: enabled && kind === 'person' },
  );
  useHotkeys('d', () => handleDelete([...selectedItems]), { enabled });
  useHotkeys('h', () => hidePeople({ ids: [...selectedItems] }), { enabled });
  useHotkeys('u', () => unhidePeople({ ids: [...selectedItems] }), {
    enabled,
  });

  return (
    <SelectedItemsButton<Actions>
      id="selected-people"
      name={count =>
        kind === 'family'
          ? t('{{count}} Families', { count })
          : t('{{count}} People', { count })
      }
      items={[
        ...(isSingleSelection
          ? [
              {
                name: 'rename-handle',
                text: t('Rename handle'),
                key: 'R',
              } satisfies MenuItemObject<Actions>,
            ]
          : []),
        // Families can't be members of families, so only people can be added
        ...(kind === 'person'
          ? [
              {
                name: 'add-to-family',
                text: t('Add to family…'),
                key: 'F',
              } satisfies MenuItemObject<Actions>,
            ]
          : []),
        { name: 'delete', text: t('Delete'), key: 'D' },
        { name: 'hide', text: t('Hide'), key: 'H' },
        { name: 'unhide', text: t('Unhide'), key: 'U' },
      ]}
      onSelect={handleSelect}
    />
  );
}
