// fork: people-tags (fork-only file)
//
// Grammar and helpers for people-tags (`@handle`). People-tags are a separate
// kind from `#tags`: they match case-insensitively and live in their own
// `people` table.
//
// A handle is `PART([-.]PART)*`, where a PART is a run of letters, digits
// and combining marks that starts with a letter or digit, so `@mary-ann` and
// `@j.smith` are both handles. In notes, a handle starts with `@` and:
// - doesn't start right after a letter, digit, mark, `_`, `@`, `.` or `/`,
//   so `me@example.com`, `@@escape` and URL paths stay text;
// - doesn't start inside a `#tag` token, because the tag parser already owns
//   that whole token (`#food@shawn` is one tag);
// - ends at the end of the text, at whitespace, or at punctuation. `.` and `-`
//   end it only when no letter or digit follows (otherwise they join two
//   parts), so `lunch with @shawn.`, `@mary-ann` and `@j.smith` all work.

const WORD = '\\p{L}\\p{M}\\p{N}';
const PART = `[\\p{L}\\p{N}][${WORD}]*`;
const HANDLE = `${PART}(?:[-.]${PART})*`;

// Characters that may directly follow a handle. Curly quotes, `»` and `…`
// are included because phone keyboards insert them (`@shawn\u2019s`).
const TERMINATORS = '\\s#@,;:!?)\\]}"\'\u2019\u201D\u00BB\u2026';

function boundaries(word: string) {
  return {
    lead: `(?<![${word}_@./])(?<!#\\S*)@`,
    end: `(?=$|[${TERMINATORS}]|[.\\-](?![${word}]))`,
  };
}

const jsBoundaries = boundaries(WORD);

/**
 * Matches a people-tag in notes. Group 1 is the handle without the `@`, as
 * typed. The regex is global: use it with `matchAll`/`replace`, which don't
 * share `lastIndex` state between calls.
 */
export const PERSON_RE = new RegExp(
  `${jsBoundaries.lead}(${HANDLE})${jsBoundaries.end}`,
  'gu',
);

const HANDLE_RE = new RegExp(`^${HANDLE}$`, 'u');

export type PersonMatch = {
  /** The handle without the `@`, with the casing used in the text. */
  handle: string;
  /** Offset of the `@` in the text. */
  start: number;
  /** Offset just past the handle's last character. */
  end: number;
};

export function findPeopleInText(text: string): PersonMatch[] {
  if (!text) return [];
  return [...text.matchAll(PERSON_RE)].map(match => {
    const start = match.index ?? 0;
    return { handle: match[1], start, end: start + match[0].length };
  });
}

/**
 * Returns the unique handles in `text`, compared case-insensitively. Each one
 * keeps the casing of its first occurrence.
 */
export function extractPeopleFromText(text: string): string[] {
  const seen = new Set<string>();
  const handles: string[] = [];
  for (const { handle } of findPeopleInText(text)) {
    const key = normalizeHandle(handle);
    if (!seen.has(key)) {
      seen.add(key);
      handles.push(handle);
    }
  }
  return handles;
}

function foldCase(value: string) {
  // `toLowerCase` turns a word-final `Σ` into `ς`, so fold both sigmas.
  return value.toLowerCase().replace(/ς/g, 'σ');
}

/**
 * The identity used to compare handles: no leading `@`, case-folded. Use it
 * only for comparisons. Store and display handles as entered.
 */
export function normalizeHandle(handle: string): string {
  return foldCase(handle.replace(/^@+/, ''));
}

/** Whether `handle` (without the `@`) is a valid people-tag handle. */
export function isValidHandle(handle: string): boolean {
  return HANDLE_RE.test(handle);
}

/**
 * The default handle for a person: lowercase, whitespace runs become `-`,
 * other characters are dropped. Periods are dropped too: they are allowed
 * in custom handles, but generated ones only use `-`.
 * `Mary Ann` + `O'Brien` gives `mary-ann-obrien`. Returns '' when the name
 * has nothing usable.
 */
export function generateHandle(first: string, last: string): string {
  const handle = [first, last]
    .filter(Boolean)
    .join(' ')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/gu, '-')
    .replace(/[^\p{L}\p{M}\p{N}-]/gu, '')
    // A combining mark can't start a part once its base character is gone.
    .replace(/(^|-)\p{M}+/gu, '$1')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return isValidHandle(handle) ? handle : '';
}

/** The default handle for a family: `Smith` gives `smith-family`. */
export function generateFamilyHandle(familyName: string): string {
  const base = generateHandle('', familyName);
  if (!base) return '';
  return base === 'family' || base.endsWith('-family')
    ? base
    : `${base}-family`;
}

function pluralize(handle: string) {
  return /(s|x|z|ch|sh)$/u.test(handle) ? `${handle}es` : `${handle}s`;
}

/**
 * Handle options for a family, best first, leaving out any `isTaken`
 * reports as used. For `Smith` with members Joe and Jane: `smith-family`
 * (or the first free `smith-family-2`, `-3`, ...), `smiths`,
 * `joe-jane-smith` and `smiths-joe-jane`. The first option is always
 * there when the name gives a handle at all.
 */
export function suggestFamilyHandles(
  familyName: string,
  memberFirstNames: string[],
  isTaken: (handle: string) => boolean,
): string[] {
  const fallback = generateFamilyHandle(familyName);
  if (!fallback) return [];

  const options: string[] = [];
  const add = (handle: string) => {
    const key = normalizeHandle(handle);
    if (
      isValidHandle(handle) &&
      !isTaken(handle) &&
      !options.some(option => normalizeHandle(option) === key)
    ) {
      options.push(handle);
    }
  };

  if (isTaken(fallback)) {
    for (let n = 2; n < 1000; n++) {
      if (!isTaken(`${fallback}-${n}`)) {
        add(`${fallback}-${n}`);
        break;
      }
    }
  } else {
    add(fallback);
  }

  // `Smith Family` gives `smith`, not `smith-family`
  const base = fallback.replace(/-?family$/u, '');
  if (base) {
    const plural = pluralize(base);
    add(plural);
    const firsts = memberFirstNames
      .map(name => generateHandle(name, ''))
      .filter(Boolean)
      .join('-');
    if (firsts) {
      add(`${firsts}-${base}`);
      add(`${plural}-${firsts}`);
    }
  }
  return options;
}

function capitalize(part: string) {
  const [head = '', ...rest] = [...part];
  return head.toUpperCase() + rest.join('');
}

/**
 * Guesses a name from a handle found in notes: the first part is the first
 * name, the remaining parts form the last name. `@mary-ann-obrien` gives
 * `{ first: 'Mary', last: 'Ann Obrien' }`, `@j.smith` gives `J` + `Smith`.
 */
export function splitHandle(handle: string): { first: string; last: string } {
  const [first = '', ...rest] = handle
    .replace(/^@+/, '')
    .split(/[-.]/)
    .filter(Boolean);
  return {
    first: capitalize(first),
    last: rest.map(capitalize).join(' '),
  };
}

/**
 * Rewrites every `@oldHandle` in `notes` (compared case-insensitively) to
 * `@newHandle`, written exactly as given. Escaped `@@oldHandle` text and
 * longer handles that merely start with `oldHandle` are left alone.
 */
export function renamePersonInNotes(
  notes: string,
  oldHandle: string,
  newHandle: string,
): string {
  if (!notes) return notes;
  const target = normalizeHandle(oldHandle);
  const replacement = `@${newHandle.replace(/^@+/, '')}`;
  return notes.replace(PERSON_RE, (match, handle: string) =>
    normalizeHandle(handle) === target ? replacement : match,
  );
}

// The platform `regexp()` builds `new RegExp(pattern)` without flags, so the
// AQL regex can't use `\p{…}` or `i`. Non-ASCII letters are approximated by
// code point ranges, leaving out Latin-1 punctuation, General Punctuation
// (curly quotes, dashes, `…`), CJK punctuation and surrogates (emoji).
const AQL_WORD =
  '0-9A-Za-z\\u00C0-\\u1FFF\\u2070-\\u2FFF\\u3040-\\uD7FF\\uE000-\\uFFEF';
const aqlBoundaries = boundaries(AQL_WORD);

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
}

function caseInsensitiveChar(char: string) {
  const folded = foldCase(char);
  const variants = new Set(
    [char, char.toLowerCase(), char.toUpperCase()].filter(
      variant => [...variant].length === 1 && foldCase(variant) === folded,
    ),
  );
  if (folded === 'σ') {
    variants.add('σ').add('ς').add('Σ');
  }
  if (variants.size === 1) {
    return escapeRegex(char);
  }
  const options = [...variants];
  return options.every(option => option.length === 1)
    ? `[${options.join('')}]`
    : `(?:${options.map(escapeRegex).join('|')})`;
}

/**
 * A pattern for AQL `$regexp` that matches notes mentioning `@handle`,
 * case-insensitively. Throws for an invalid handle, since that would mean an
 * invalid row got into the `people` table.
 */
export function makePersonAqlRegex(handle: string): string {
  const bare = handle.replace(/^@+/, '');
  if (!isValidHandle(bare)) {
    throw new Error(`Invalid people-tag handle: ${JSON.stringify(handle)}`);
  }
  const body = [...bare].map(caseInsensitiveChar).join('');
  return `${aqlBoundaries.lead}${body}${aqlBoundaries.end}`;
}
