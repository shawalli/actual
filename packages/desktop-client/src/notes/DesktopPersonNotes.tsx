// fork: people-tags (fork-only file)
import React from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgUserGroup } from '@actual-app/components/icons/v1';
import { SpaceBetween } from '@actual-app/components/space-between';
import { View } from '@actual-app/components/view';

import { usePeopleByHandle } from '#hooks/usePeople';
import { usePersonCSS } from '#hooks/usePersonCSS';

type DesktopPersonNotesProps = {
  /** The text as typed, including the `@`. */
  content: string;
  handle: string;
  /** Called with `content` when the chip is pressed. */
  onPress?: (content: string) => void;
  separator: string;
};

export function DesktopPersonNotes({
  content,
  handle,
  onPress,
  separator,
}: DesktopPersonNotesProps) {
  const { t } = useTranslation();
  const getPersonCSS = usePersonCSS();
  const person = usePeopleByHandle()(handle);

  return (
    <View style={{ display: 'inline' }}>
      <Button
        variant="bare"
        className={getPersonCSS(handle)}
        onPress={() => onPress?.(content)}
      >
        {person?.kind === 'family' ? (
          <SpaceBetween
            direction="horizontal"
            gap={4}
            wrap={false}
            align="center"
          >
            <SvgUserGroup
              width={10}
              height={10}
              aria-label={t('Family')}
              style={{ flexShrink: 0 }}
            />
            <span>{content}</span>
          </SpaceBetween>
        ) : (
          content
        )}
      </Button>
      {separator}
    </View>
  );
}
