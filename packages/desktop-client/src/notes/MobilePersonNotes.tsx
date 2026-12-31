// fork: people-tags (fork-only file)
import React from 'react';

import { SvgUserGroup } from '@actual-app/components/icons/v1';
import { Text } from '@actual-app/components/text';

import { usePeopleByHandle } from '#hooks/usePeople';
import { usePersonCSS } from '#hooks/usePersonCSS';

type MobilePersonNotesProps = {
  content: string;
  handle: string;
  separator: string;
};

export function MobilePersonNotes({
  content,
  handle,
  separator,
}: MobilePersonNotesProps) {
  const getPersonCSS = usePersonCSS();
  const person = usePeopleByHandle()(handle);
  return (
    <>
      <Text className={getPersonCSS(handle, { compact: true })}>
        {person?.kind === 'family' && (
          <SvgUserGroup
            width={10}
            height={10}
            style={{ marginRight: 4, flexShrink: 0 }}
          />
        )}
        {content}
      </Text>
      {separator}
    </>
  );
}
