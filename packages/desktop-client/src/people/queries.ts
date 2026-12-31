// fork: people-tags (fork-only file)
import { send } from '@actual-app/core/platform/client/connection';
import type { PersonEntity } from '@actual-app/core/types/models';
import { queryOptions } from '@tanstack/react-query';

export const peopleQueries = {
  all: () => ['people'],
  lists: () => [...peopleQueries.all(), 'lists'],
  list: () =>
    queryOptions<PersonEntity[]>({
      queryKey: [...peopleQueries.lists()],
      queryFn: () => send('people-get'),
      placeholderData: [],
      // Manually invalidated when people or family members change
      staleTime: Infinity,
    }),
};
