// fork: people-tags (fork-only file)
import React from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgUserGroup } from '@actual-app/components/icons/v1';
import { SvgRemove } from '@actual-app/components/icons/v2';
import { SpaceBetween } from '@actual-app/components/space-between';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { usePeopleByHandle } from '#hooks/usePeople';
import { usePersonCSS, usePersonPillStyle } from '#hooks/usePersonCSS';

type DesktopPersonNotesProps = {
  /** The text as typed, including the `@`. */
  content: string;
  handle: string;
  /** Called with `content` when the chip is pressed. */
  onPress?: (content: string) => void;
  /** When provided, hovering the chip reveals a button that calls this. */
  onRemove?: () => void;
  separator: string;
};

const REMOVE_BADGE_SIZE = 14;
const REMOVE_ICON_SIZE = 8;

export function DesktopPersonNotes({
  content,
  handle,
  onPress,
  onRemove,
  separator,
}: DesktopPersonNotesProps) {
  const { t } = useTranslation();
  const getPersonCSS = usePersonCSS();
  const getPersonPillStyle = usePersonPillStyle();
  const person = usePeopleByHandle()(handle);

  const personButton = (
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
  );

  if (!onRemove) {
    return (
      <View style={{ display: 'inline' }}>
        {personButton}
        {separator}
      </View>
    );
  }

  const { color, backgroundColor, backgroundColorHovered, isHidden } =
    getPersonPillStyle(handle);

  // Same wrapper and badge as a tag's chip (DesktopTaggedNotes): the wrapper
  // takes exactly the chip's box so the chip renders the same as without it,
  // and the badge is out of flow so revealing it never shifts the text.
  const wrapperClassName = css({
    position: 'relative',
    display: 'inline-flex',
    '& > [data-person-remove]': { display: 'none' },
    // Separate rules: a browser that can't parse `:has()` would otherwise drop
    // the whole selector list, hover included.
    '&:hover > [data-person-remove]': { display: 'flex' },
    '&:has(:focus-visible) > [data-person-remove]': { display: 'flex' },
    // Keep the chip highlighted while the pointer is over the badge, which
    // overlays the chip button and so takes its hover state away.
    '&:hover > :first-child': { backgroundColor: backgroundColorHovered },
  });

  const badgeBackground = `${color} !important`;
  const removeClassName = css({
    position: 'absolute',
    top: 0,
    right: 0,
    width: REMOVE_BADGE_SIZE,
    height: REMOVE_BADGE_SIZE,
    padding: 0,
    borderRadius: '50%',
    boxSizing: 'border-box',
    border: `1px solid ${backgroundColor}`,
    opacity: isHidden ? 0.5 : undefined,
    // !important overrides the bare button's own state colors.
    backgroundColor: badgeBackground,
    color: `${backgroundColor} !important`,
    cursor: 'pointer',
    '&[data-hovered], &[data-pressed], &[data-focus-visible]': {
      backgroundColor: `color-mix(in srgb, ${color} 70%, ${backgroundColor}) !important`,
    },
  });

  return (
    <View style={{ display: 'inline' }}>
      <span className={wrapperClassName}>
        {personButton}
        <Button
          variant="bare"
          data-person-remove
          className={removeClassName}
          aria-label={t('Remove {{handle}}', { handle: content })}
          onPress={onRemove}
        >
          <SvgRemove width={REMOVE_ICON_SIZE} height={REMOVE_ICON_SIZE} />
        </Button>
      </span>
      {separator}
    </View>
  );
}
