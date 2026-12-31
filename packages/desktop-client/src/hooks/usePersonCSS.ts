// fork: people (fork-only file)
import { useCallback } from 'react';

import { theme as themeStyle } from '@actual-app/components/theme';
import { css } from '@emotion/css';

import { usePeopleByHandle } from './usePeople';

type PersonPillColors = {
  color: string;
  backgroundColor: string;
  backgroundColorHovered: string;
  isCustomColor: boolean;
};

/**
 * What a person chip looks like: the row's own color wins, otherwise the
 * theme's person tokens. An unknown handle gets the default colors too.
 */
export function getPersonCSSColors(color?: string | null): PersonPillColors {
  if (!color) {
    return {
      color: themeStyle.notePersonHandleText,
      backgroundColor: themeStyle.notePersonHandleBackground,
      backgroundColorHovered: themeStyle.notePersonHandleBackgroundHover,
      isCustomColor: false,
    };
  }

  // see: https://www.w3.org/TR/AERT/#color-contrast
  const r = parseInt(color.substring(1, 3), 16);
  const g = parseInt(color.substring(3, 5), 16);
  const b = parseInt(color.substring(5, 7), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;

  if (brightness >= 125) {
    return {
      // oxlint-disable-next-line actual/no-color-literals
      color: 'black',
      backgroundColor: color,
      backgroundColorHovered: `color-mix(in srgb, ${color} 80%, black)`,
      isCustomColor: true,
    };
  }

  return {
    // oxlint-disable-next-line actual/no-color-literals
    color: 'white',
    backgroundColor: color,
    backgroundColorHovered: `color-mix(in srgb, ${color} 70%, white)`,
    isCustomColor: true,
  };
}

export function usePersonCSS(opts?: { ellipsis?: boolean }) {
  const findPerson = usePeopleByHandle();

  return useCallback(
    (
      handle: string,
      options: { color?: string | null; compact?: boolean } = {},
    ) => {
      const person = findPerson(handle);
      const { color, backgroundColor, backgroundColorHovered, isCustomColor } =
        // row color > theme token
        getPersonCSSColors(options.color ?? person?.color);

      return css({
        ...(opts?.ellipsis
          ? {
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '100%',
              display: 'inline-block',
              whiteSpace: 'nowrap',
            }
          : { display: 'inline-flex' }),
        opacity: person?.hidden ? 0.5 : undefined,
        padding: options.compact ? '0px 7px' : '3px 7px',
        borderRadius: 16,
        userSelect: 'none',
        backgroundColor,
        // A bare Button's hover style resets the label color, which would
        // leave dark text on a dark custom color, so keep it with !important.
        color: isCustomColor ? `${color} !important` : color,
        cursor: 'pointer',
        '&[data-hovered]': { backgroundColor: backgroundColorHovered },
        '&[data-pressed]': { backgroundColor: backgroundColorHovered },
      });
    },
    [findPerson, opts],
  );
}

type PersonPillStyle = {
  color: string;
  backgroundColor: string;
  backgroundColorHovered: string;
  isHidden: boolean;
};

/**
 * Returns a getter for what a person chip looks like (its plain colors, and
 * whether the person is hidden, which draws it faded), for callers that build
 * styles around the chip rather than use the chip class itself.
 */
export function usePersonPillStyle() {
  const findPerson = usePeopleByHandle();

  return (handle: string): PersonPillStyle => {
    const person = findPerson(handle);
    const { color, backgroundColor, backgroundColorHovered } =
      getPersonCSSColors(person?.color);
    return {
      color,
      backgroundColor,
      backgroundColorHovered,
      isHidden: Boolean(person?.hidden),
    };
  };
}
