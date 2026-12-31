import React, { Fragment } from 'react';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';

import { DesktopLinkedNotes } from './DesktopLinkedNotes';
import { DesktopPersonNotes } from './DesktopPersonNotes'; // fork: people-tags
import { DesktopTaggedNotes } from './DesktopTaggedNotes';
import { parseNotes, removeTagFromNotes } from './linkParser';
import { MobileLinkedNotes } from './MobileLinkedNotes';
import { MobilePersonNotes } from './MobilePersonNotes'; // fork: people-tags
import { MobileTaggedNotes } from './MobileTaggedNotes';

type NotesTagFormatterProps = {
  notes: string;
  /**
   * Called with the chip's text when a tag is pressed. Fork: people-tags
   * chips call it too, with the `@handle` text, so callers tell the two apart
   * by the first character.
   */
  onNotesTagClick?: (tag: string) => void;
  /**
   * Called with the updated notes when a tag is removed. When omitted, tags
   * can't be removed.
   */
  onNotesChange?: (notes: string) => void;
};

export function NotesTagFormatter({
  notes,
  onNotesTagClick,
  onNotesChange,
}: NotesTagFormatterProps) {
  const { isNarrowWidth } = useResponsive();

  const segments = parseNotes(notes);

  return (
    <>
      {segments.map((segment, index) => {
        const isLast = index === segments.length - 1;
        const nextSegment = segments[index + 1];
        // Add separator (space) after segment if next segment doesn't start with whitespace
        const separator =
          isLast ||
          (nextSegment?.type === 'text' && /^\s/.test(nextSegment.content))
            ? ''
            : ' ';

        switch (segment.type) {
          case 'text':
            return <Fragment key={index}>{segment.content}</Fragment>;

          case 'tag':
            if (isNarrowWidth) {
              return (
                <MobileTaggedNotes
                  key={index}
                  content={segment.content}
                  tag={segment.tag}
                  separator={separator}
                />
              );
            }
            return (
              <DesktopTaggedNotes
                key={index}
                onPress={onNotesTagClick}
                onRemove={
                  onNotesChange &&
                  (() => onNotesChange(removeTagFromNotes(notes, segment)))
                }
                content={segment.content}
                tag={segment.tag}
                separator={separator}
              />
            );

          // fork: people-tags
          case 'person':
            if (isNarrowWidth) {
              return (
                <MobilePersonNotes
                  key={index}
                  content={segment.content}
                  handle={segment.handle}
                  separator={separator}
                />
              );
            }
            return (
              <DesktopPersonNotes
                key={index}
                onPress={onNotesTagClick}
                onRemove={
                  onNotesChange &&
                  (() => onNotesChange(removeTagFromNotes(notes, segment)))
                }
                content={segment.content}
                handle={segment.handle}
                separator={separator}
              />
            );

          case 'link':
            if (isNarrowWidth) {
              return (
                <MobileLinkedNotes
                  key={index}
                  displayText={segment.displayText}
                  url={segment.url}
                  separator={separator}
                  isFilePath={segment.isFilePath}
                />
              );
            }
            return (
              <DesktopLinkedNotes
                key={index}
                displayText={segment.displayText}
                url={segment.url}
                separator={separator}
                isFilePath={segment.isFilePath}
              />
            );

          default:
            return null;
        }
      })}
    </>
  );
}
