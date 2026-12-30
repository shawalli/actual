// fork: people-tags (fork-only file)
import { useMemo } from 'react';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { SvgUserGroup } from '@actual-app/components/icons/v1';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';
import { byLengthAsc, byStartAsc, Fzf } from 'fzf';

import { useCurrentWordRange } from '#hooks/useCurrentWordRange';
import { useCursorPosition } from '#hooks/useCursorPosition';
import { useInputRefValue } from '#hooks/useInputRefValue';
import { useVisiblePeople } from '#hooks/usePeople';
import { usePersonCSS } from '#hooks/usePersonCSS';
import { useRefEventListener } from '#hooks/useRefEventListener';

/**
 * Whether `word` is a single leading `@` followed by anything but another
 * `@`. `@@name` is the escape for a literal `@name`, so it never opens the
 * list.
 */
export function isPersonQuery(word: string) {
  return /^@(?!@)/.test(word);
}

type NotePersonAutocompleteProps = {
  inputRef: RefObject<HTMLInputElement | null>;
};

/**
 * The `@` counterpart of the `#` suggestions in NoteTagAutocomplete: lists
 * people and families matching the current word by handle, first name, last
 * name or family name. Picking one inserts `@handle ` with the handle's stored
 * casing.
 */
export function NotePersonAutocomplete({
  inputRef,
}: NotePersonAutocompleteProps) {
  const { t } = useTranslation();
  const [note, setNote] = useInputRefValue(inputRef);
  const [cursorPosition] = useCursorPosition(inputRef);
  const [startIdx, endIdx] = useCurrentWordRange(note, cursorPosition);
  const currentWord = note.slice(startIdx, endIdx);
  const isActive = isPersonQuery(currentWord);
  const query = isActive ? currentWord.slice(1) : '';

  const { data: people = [] } = useVisiblePeople();
  const matches = useMemo(() => {
    if (!isActive) return [];
    if (!query) return people;
    return new Fzf(people, {
      selector: person =>
        [person.handle, person.firstName, person.lastName]
          .filter(Boolean)
          .join(' '),
      limit: 100,
      tiebreakers: [byLengthAsc, byStartAsc],
      casing: 'case-insensitive',
    })
      .find(query)
      .map(item => item.item);
  }, [isActive, query, people]);

  const getPersonCSS = usePersonCSS({ ellipsis: true });

  function handleSelect(handle: string) {
    if (!inputRef.current) return;
    const newValue =
      note.slice(0, startIdx) + '@' + handle + ' ' + note.slice(endIdx);
    setNote(newValue);
    const newPos = startIdx + handle.length + 2;

    inputRef.current.setSelectionRange(newPos, newPos);
    document.dispatchEvent(new Event('selectionchange'));
  }

  useRefEventListener(inputRef, 'keydown', e => {
    if (e.key !== 'Tab' || !matches.length) return;
    e.preventDefault();
    e.stopPropagation();
    handleSelect(matches[0].handle);
  });

  const hideScrollbar = css({
    'scrollbar-width': 'none',
    '-ms-overflow-style': 'none',
    '&::-webkit-scrollbar': {
      display: 'none',
    },
  });

  return (
    <View
      style={{
        width: '100%',
        padding: '4px 8px 4px 8px',
        borderRadius: 30,
        overflowX: 'auto',
        height: matches.length ? 30 : 0,
        transitionProperty: 'height',
        transitionDuration: '100ms',
      }}
      className={hideScrollbar}
    >
      <View
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'end',
          flexWrap: 'nowrap',
          gap: 4,
          paddingRight: 8,
        }}
      >
        {matches.map(person => (
          <div key={person.id}>
            <button
              type="button"
              style={{
                border: 'none',
                height: 22,
                maxWidth: '50dvw',
              }}
              className={getPersonCSS(person.handle)}
              onMouseDown={e => e.preventDefault()} // stops input from losing focus
              onClick={() => handleSelect(person.handle)}
            >
              {person.kind === 'family' && (
                <SvgUserGroup
                  width={10}
                  height={10}
                  aria-label={t('Family')}
                  style={{ marginRight: 4, flexShrink: 0 }}
                />
              )}
              @{person.handle}
            </button>
          </div>
        ))}
      </View>
    </View>
  );
}
