// fork: people-tags (fork-only file)
import { send } from '@actual-app/core/platform/client/connection';
import type { PersonEntity } from '@actual-app/core/types/models';

import { pushModal } from '#modals/modalsSlice';
import { useRenamePersonMutation } from '#people';
import { useDispatch } from '#redux';

/**
 * Changes to a person's or family's handle that rewrite notes first ask
 * "Update N transactions?", using the read-only `people-rename-preview`
 * count. A change that touches no notes just runs.
 */
export function useRenamePersonWithPreview() {
  const dispatch = useDispatch();
  const { mutate: renamePerson } = useRenamePersonMutation();

  /** Runs `apply` once the user has confirmed a rename to `handle`. */
  async function confirmThen(
    person: Pick<PersonEntity, 'id' | 'handle'>,
    handle: string,
    apply: () => void,
  ) {
    let count = 0;
    try {
      count = await send('people-rename-preview', { id: person.id, handle });
    } catch {
      // An invalid or taken handle: applying reports that error itself.
    }

    if (count === 0) {
      apply();
      return;
    }
    dispatch(
      pushModal({
        modal: {
          name: 'people-rename-confirm',
          options: {
            oldHandle: person.handle,
            newHandle: handle.replace(/^@+/, ''),
            count,
            onConfirm: apply,
          },
        },
      }),
    );
  }

  /** Renames the handle, asking first when notes would change. */
  function rename(person: Pick<PersonEntity, 'id' | 'handle'>, handle: string) {
    return confirmThen(person, handle, () =>
      renamePerson({ id: person.id, handle }),
    );
  }

  return { rename, confirmThen };
}
