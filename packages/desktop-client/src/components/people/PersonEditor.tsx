// fork: people-tags (fork-only file)
import type { RefObject } from 'react';

import { Button } from '@actual-app/components/button';
import { ColorPicker } from '@actual-app/components/color-picker';
import type { PersonEntity } from '@actual-app/core/types/models';

import { usePersonCSS } from '#hooks/usePersonCSS';
import { useUpdatePersonMutation } from '#people';

type PersonEditorProps = {
  person: PersonEntity;
  ref: RefObject<HTMLButtonElement | null>;
};

/** The person's chip, which opens a color picker. */
export function PersonEditor({ person, ref }: PersonEditorProps) {
  const getPersonCSS = usePersonCSS({ ellipsis: true });
  const { mutate: updatePerson } = useUpdatePersonMutation();

  return (
    <ColorPicker
      value={person.color ?? undefined}
      onChange={color =>
        updatePerson({ id: person.id, color: color.toString('hex') })
      }
    >
      <Button variant="bare" className={getPersonCSS(person.handle)} ref={ref}>
        @{person.handle}
      </Button>
    </ColorPicker>
  );
}
