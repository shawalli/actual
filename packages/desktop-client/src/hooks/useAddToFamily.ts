// fork: people-tags (fork-only file)
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

/** Opens the "add to a family" dialog for the given people. */
export function useAddToFamily() {
  const dispatch = useDispatch();
  return (
    personIds: string[],
    callbacks: {
      onDone?: () => void;
      onRemove?: (personId: string) => void;
    } = {},
  ) =>
    dispatch(
      pushModal({
        modal: {
          name: 'people-add-to-family',
          options: { personIds, ...callbacks },
        },
      }),
    );
}
