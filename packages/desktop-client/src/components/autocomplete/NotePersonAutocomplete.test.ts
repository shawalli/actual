// fork: people-tags (fork-only file)
import { isPersonQuery } from './NotePersonAutocomplete';

describe('isPersonQuery', () => {
  it.each(['@', '@a', '@Jane-Smith', '@j.smith'])('opens for %j', word => {
    expect(isPersonQuery(word)).toBe(true);
  });

  it.each(['', '#a', '@@', '@@escape', 'me@example.com', 'a@'])(
    'stays closed for %j',
    word => {
      expect(isPersonQuery(word)).toBe(false);
    },
  );
});
