// fork: people-tags (fork-only file)
import { regexp } from '#platform/server/sqlite/regexp';

import {
  extractPeopleFromText,
  findPeopleInText,
  generateFamilyHandle,
  generateHandle,
  isValidHandle,
  makePersonAqlRegex,
  normalizeHandle,
  renamePersonInNotes,
  splitHandle,
  suggestFamilyHandles,
} from './people';

function aqlMatches(handle: string, notes: string) {
  return regexp(makePersonAqlRegex(handle), notes) === 1;
}

describe('extractPeopleFromText', () => {
  test.each([
    ['@alice', ['alice']],
    ['@alice @bob', ['alice', 'bob']],
    ['Please contact @alice for details', ['alice']],
    ['Assigned to @alice', ['alice']],
    ['@alice #2025 @bob #budget', ['alice', 'bob']],
    ['lunch with @shawn.', ['shawn']],
    [
      '@shawn, @bob; @eve: @amy! @joe? (@kim) [@lee] {@ann}',
      ['shawn', 'bob', 'eve', 'amy', 'joe', 'kim', 'lee', 'ann'],
    ],
    [
      '"@shawn" \'@bob\' \u201C@amy\u201D \u2018@eve\u2019',
      ['shawn', 'bob', 'amy', 'eve'],
    ],
    ['@shawn\u2019s treat', ['shawn']],
    ['wait for @shawn...', ['shawn']],
    ['@shawn-', ['shawn']],
    ['line one\n@shawn\tand @bob', ['shawn', 'bob']],
  ])('%j', (notes, expected) => {
    expect(extractPeopleFromText(notes)).toEqual(expected);
  });

  test('returns nothing for empty notes', () => {
    expect(extractPeopleFromText('')).toEqual([]);
  });

  test('leaves emails and URLs alone', () => {
    expect(
      extractPeopleFromText(
        'me@example.com josé@example.com https://example.com/@shawn x.@bob a_@c',
      ),
    ).toEqual([]);
  });

  test('periods join parts, like hyphens', () => {
    expect(
      extractPeopleFromText('@j.smith @joe.jane-smith @example.com @a.b.c'),
    ).toEqual(['j.smith', 'joe.jane-smith', 'example.com', 'a.b.c']);
  });

  test('a period not followed by a letter or digit ends the handle', () => {
    expect(
      extractPeopleFromText('@j.smith. @a..b @c.-d @e.\u2019 @f.'),
    ).toEqual(['j.smith', 'a', 'c', 'e', 'f']);
  });

  test('`@@` escapes a handle', () => {
    expect(extractPeopleFromText('@@escape @@@x')).toEqual([]);
  });

  test('a handle must start with a letter or digit', () => {
    expect(extractPeopleFromText('@ @- @-shawn @_x @.x')).toEqual([]);
  });

  test('handles can contain any number of hyphens', () => {
    expect(
      extractPeopleFromText('@mary-ann @mary-ann-o-brien @a--b @2025-trip'),
    ).toEqual(['mary-ann', 'mary-ann-o-brien', 'a', '2025-trip']);
  });

  test('unicode letters, digits and combining marks', () => {
    expect(
      extractPeopleFromText('@josé @zoë @Łukasz @李雷 @राम @jose\u0301 @x2'),
    ).toEqual(['josé', 'zoë', 'Łukasz', '李雷', 'राम', 'jose\u0301', 'x2']);
  });

  test('mixed `#` and `@` in one word', () => {
    // A `#tag` owns its whole token, so `@` inside it is part of the tag.
    expect(extractPeopleFromText('#food@shawn #food,@shawn ##x@y')).toEqual([]);
    // A handle followed by `#` ends there and the tag starts.
    expect(extractPeopleFromText('@shawn#food @bob#work#home')).toEqual([
      'shawn',
      'bob',
    ]);
    // An `@` right after a handle reads like an email, so it isn't a second one.
    expect(extractPeopleFromText('@shawn@bob')).toEqual(['shawn']);
  });

  test('mixed tags and people in one note', () => {
    expect(
      extractPeopleFromText('#dinner with @Shawn and @bob #2025 @@not'),
    ).toEqual(['Shawn', 'bob']);
  });

  test('dedupes case-insensitively and keeps the first casing', () => {
    expect(extractPeopleFromText('@Shawn @SHAWN @shawn @Bob')).toEqual([
      'Shawn',
      'Bob',
    ]);
  });
});

describe('findPeopleInText', () => {
  test('reports offsets of the `@` and the end of the handle', () => {
    const notes = 'hi @Shawn, and @mary-ann.';
    const found = findPeopleInText(notes);
    expect(found).toEqual([
      { handle: 'Shawn', start: 3, end: 9 },
      { handle: 'mary-ann', start: 15, end: 24 },
    ]);
    for (const { handle, start, end } of found) {
      expect(notes.slice(start, end)).toBe(`@${handle}`);
    }
  });

  test('is repeatable (no shared lastIndex state)', () => {
    expect(findPeopleInText('@a @b')).toHaveLength(2);
    expect(findPeopleInText('@a @b')).toHaveLength(2);
  });
});

describe('normalizeHandle', () => {
  test('strips `@` and folds case', () => {
    expect(normalizeHandle('@Mary-Ann')).toBe('mary-ann');
    expect(normalizeHandle('JOSÉ')).toBe('josé');
    expect(normalizeHandle('ΟΔΟΣ')).toBe(normalizeHandle('οδοσ'));
  });
});

describe('isValidHandle', () => {
  test.each([
    'shawn',
    'Mary-Ann',
    'a-b-c-d',
    'josé',
    '李雷',
    '2025',
    'x1-2y',
    'a.b',
    'j.smith',
    'joe.jane-smith',
  ])('accepts %j', handle => expect(isValidHandle(handle)).toBe(true));

  test.each([
    '',
    '@shawn',
    '-shawn',
    'shawn-',
    'a--b',
    'a b',
    'a..b',
    'a.',
    '.a',
    'a.-b',
    'a-.b',
    'a_b',
    "o'brien",
    'a#b',
    'a$b',
    'a(b)',
    'a[b]',
    'a*b',
    'a\\b',
    '\u0301a',
  ])('rejects %j', handle => expect(isValidHandle(handle)).toBe(false));
});

describe('generateHandle', () => {
  test.each([
    ['Shawn', 'Wallis', 'shawn-wallis'],
    ['Mary Ann', "O'Brien", 'mary-ann-obrien'],
    ['  Jane  ', '  Smith-Jones ', 'jane-smith-jones'],
    ['Jane', 'Smith - Jones', 'jane-smith-jones'],
    ['José', 'Núñez', 'josé-núñez'],
    ['Jose\u0301', '', 'josé'],
    ['Cher', '', 'cher'],
    ['', 'Smith', 'smith'],
    ['J.R.R.', 'Tolkien', 'jrr-tolkien'],
    ['Dr. Who', '', 'dr-who'],
    ['!!!', '', ''],
    ['', '', ''],
  ])('%j + %j → %j', (first, last, expected) => {
    expect(generateHandle(first, last)).toBe(expected);
  });

  test('generated handles are valid', () => {
    for (const [first, last] of [
      ['Mary Ann', "O'Brien"],
      ['José', 'Núñez'],
      ['J.R.R.', 'Tolkien'],
    ]) {
      expect(isValidHandle(generateHandle(first, last))).toBe(true);
    }
  });
});

describe('generateFamilyHandle', () => {
  test.each([
    ['Smith', 'smith-family'],
    ['Van der Berg', 'van-der-berg-family'],
    ['Smith Family', 'smith-family'],
    ['Family', 'family'],
    ['', ''],
  ])('%j → %j', (name, expected) => {
    expect(generateFamilyHandle(name)).toBe(expected);
  });
});

describe('suggestFamilyHandles', () => {
  const takenBy =
    (...handles: string[]) =>
    (handle: string) =>
      handles.map(normalizeHandle).includes(normalizeHandle(handle));

  test('offers the default, the plural and member-name forms', () => {
    expect(suggestFamilyHandles('Smith', ['Joe', 'Jane'], takenBy())).toEqual([
      'smith-family',
      'smiths',
      'joe-jane-smith',
      'smiths-joe-jane',
    ]);
  });

  test('numbers the default when it is taken', () => {
    expect(
      suggestFamilyHandles(
        'Smith',
        ['Joe', 'Jane'],
        takenBy('Smith-Family', 'smith-family-2', 'SMITHS'),
      ),
    ).toEqual(['smith-family-3', 'joe-jane-smith', 'smiths-joe-jane']);
  });

  test('works without member names', () => {
    expect(suggestFamilyHandles('Jones', [], takenBy())).toEqual([
      'jones-family',
      'joneses',
    ]);
  });

  test('handles multi-word and `Family` names', () => {
    expect(suggestFamilyHandles('Van der Berg', ['Ann'], takenBy())).toEqual([
      'van-der-berg-family',
      'van-der-bergs',
      'ann-van-der-berg',
      'van-der-bergs-ann',
    ]);
    expect(suggestFamilyHandles('Smith Family', [], takenBy())).toEqual([
      'smith-family',
      'smiths',
    ]);
  });

  test('skips member names that give no handle', () => {
    expect(suggestFamilyHandles('Li', ['!!', 'Mei Ling'], takenBy())).toEqual([
      'li-family',
      'lis',
      'mei-ling-li',
      'lis-mei-ling',
    ]);
  });

  test('returns nothing for a name with no usable characters', () => {
    expect(suggestFamilyHandles('!!!', ['Joe'], takenBy())).toEqual([]);
  });
});

describe('splitHandle', () => {
  test.each([
    ['shawn', { first: 'Shawn', last: '' }],
    ['@shawn-wallis', { first: 'Shawn', last: 'Wallis' }],
    ['mary-ann-obrien', { first: 'Mary', last: 'Ann Obrien' }],
    ['McDonald', { first: 'McDonald', last: '' }],
    ['łukasz-nowak', { first: 'Łukasz', last: 'Nowak' }],
    ['j.smith', { first: 'J', last: 'Smith' }],
    ['joe.jane-smith', { first: 'Joe', last: 'Jane Smith' }],
  ])('%j', (handle, expected) => {
    expect(splitHandle(handle)).toEqual(expected);
  });

  test('round-trips through generateHandle', () => {
    for (const handle of ['shawn', 'shawn-wallis', 'mary-ann-o-brien']) {
      const { first, last } = splitHandle(handle);
      expect(generateHandle(first, last)).toBe(handle);
    }
  });
});

describe('renamePersonInNotes', () => {
  test('renames whole handles case-insensitively, writing the new casing', () => {
    expect(
      renamePersonInNotes(
        '@shawn @Shawn @SHAWN, @shawn-wallis @shawnx',
        'Shawn',
        'Shawn-W',
      ),
    ).toBe('@Shawn-W @Shawn-W @Shawn-W, @shawn-wallis @shawnx');
  });

  test('keeps escapes, emails, URLs and tags untouched', () => {
    const notes =
      '@@shawn me@shawn https://x.com/@shawn #shawn #food@shawn @shawn.';
    expect(renamePersonInNotes(notes, 'shawn', 'bob')).toBe(
      '@@shawn me@shawn https://x.com/@shawn #shawn #food@shawn @bob.',
    );
  });

  test('matches handles with periods as whole handles', () => {
    expect(
      renamePersonInNotes('@shawn.wallis and @Shawn.', 'shawn', 'sp'),
    ).toBe('@shawn.wallis and @sp.');
    expect(renamePersonInNotes('@J.Smith and @j', 'j.smith', 'js')).toBe(
      '@js and @j',
    );
  });

  test('accepts handles with or without `@`', () => {
    expect(renamePersonInNotes('@a and @b', '@a', '@c')).toBe('@c and @b');
  });

  test('treats replacement characters literally', () => {
    expect(renamePersonInNotes('@a', 'a', '$&$1')).toBe('@$&$1');
  });

  test('round-trips', () => {
    const notes = 'Dinner with @Jane, @bob and @jane-smith #food';
    const renamed = renamePersonInNotes(notes, 'jane', 'janet');
    expect(renamed).toBe('Dinner with @janet, @bob and @jane-smith #food');
    expect(renamePersonInNotes(renamed, 'janet', 'Jane')).toBe(notes);
  });

  test('leaves empty notes alone', () => {
    expect(renamePersonInNotes('', 'a', 'b')).toBe('');
  });
});

describe('makePersonAqlRegex', () => {
  test('is a flag-free pattern AQL passes through unchanged', () => {
    const pattern = makePersonAqlRegex('shawn');
    expect(() => new RegExp(pattern)).not.toThrow();
    // AQL treats a leading `$`/`:` as a field/param and unescapes `\$`/`\:`.
    expect(pattern[0]).not.toMatch(/[$:]/);
    expect(pattern).not.toMatch(/\\[$:]/);
    expect(pattern).not.toMatch(/\\p\{/);
  });

  test('matches case-insensitively', () => {
    for (const notes of ['@shawn', '@Shawn', 'x @SHAWN.', '(@sHaWn)']) {
      expect(aqlMatches('Shawn', notes)).toBe(true);
    }
    expect(aqlMatches('josé', '@JOSÉ')).toBe(true);
    expect(aqlMatches('οδος', '@ΟΔΟΣ')).toBe(true);
  });

  test('matches only the whole handle', () => {
    expect(aqlMatches('mary', '@mary-ann')).toBe(false);
    expect(aqlMatches('mary-ann', '@mary')).toBe(false);
    expect(aqlMatches('mary', '@maryann')).toBe(false);
    expect(aqlMatches('mary', '@mary-')).toBe(true);
  });

  test('accepts a leading `@`', () => {
    expect(aqlMatches('@shawn', 'hi @shawn')).toBe(true);
  });

  test('escapes the period in a handle', () => {
    expect(aqlMatches('j.smith', 'with @J.Smith.')).toBe(true);
    expect(aqlMatches('j.smith', '@jxsmith')).toBe(false);
    expect(aqlMatches('j', '@j.smith')).toBe(false);
  });

  test.each([
    'a..b',
    'a*',
    'a+b',
    'a?',
    'a$',
    '^a',
    'a|b',
    'a(b)',
    'a[b]',
    'a{2}',
    'a\\b',
    '.*',
    '',
  ])('rejects regex metacharacters: %j', handle => {
    expect(() => makePersonAqlRegex(handle)).toThrow(/Invalid people-tag/);
  });

  // The AQL regex runs without the `u` flag, so it approximates `\p{L}`.
  // These notes cover the cases where that approximation could diverge.
  const parityNotes = [
    '@shawn',
    'lunch with @Shawn.',
    '@SHAWN\u2019s treat',
    'me@shawn.com',
    'josé@shawn',
    '李@shawn',
    '\u201C@shawn\u201D',
    'see—@shawn',
    '🎉@shawn',
    '\u00A0@shawn',
    '«@shawn»',
    '@@shawn',
    '#food@shawn',
    '#food @shawn',
    '@shawn#food',
    'https://x.com/@shawn',
    '@shawn-wallis',
    '@shawn-',
    '@shawn.wallis',
    '@shawn.',
    '@shawn..',
    '@shawn.-x',
    '@shawnx',
    '@shawn…',
    'x.@shawn',
    '_@shawn',
    '-@shawn',
    '@mary-ann and @shawn',
  ];

  test.each(parityNotes)('agrees with extractPeopleFromText: %j', notes => {
    const inNotes = extractPeopleFromText(notes)
      .map(normalizeHandle)
      .includes('shawn');
    expect(aqlMatches('shawn', notes)).toBe(inNotes);
  });
});
