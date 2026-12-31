// fork: people-tags (fork-only file)
//
// Seeds the demo budget with people-tags in notes, so the legacy review can be
// tried out without typing notes by hand. It's called from one place in
// `budget.ts` (`getTagNotes`), and it's stateless: whether a transaction gets a
// handle comes from a hash of its details, never from `random()`. Calling
// `random()` here would shift the demo's random sequence for everything
// generated after it.
//
// Playwright runs (e2e and visual regression) leave notes as they are, since
// their snapshots depend on them.
import * as Platform from '#shared/platform';

// What a handle in existing notes looks like before anyone has reviewed it:
// couples' handles stand in for families, and the same handle shows up in
// different casings.
const DEMO_HANDLES = [
  '@joejanesmith', // a couple, to resolve as a family
  '@bobandsue', // another couple
  '@JoeJaneSmith', // same handle, different casing
  '@maryann', // one person
  '@dave', // one person
  '@jane-smith', // hyphenated
  '@j.smith', // dotted
];

// About one transaction in this many gets a handle
const EVERY = 11;

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Appends a demo people-tag to `notes` for some transactions. Returns `notes`
 * unchanged for the rest, and always under Playwright.
 */
export function withDemoPeople(
  notes: string,
  ...details: Array<string | number | undefined>
): string {
  if (Platform.isPlaywright) return notes;

  const h = hash(details.join('|'));
  if (h % EVERY !== 0) return notes;

  const handle = DEMO_HANDLES[Math.floor(h / EVERY) % DEMO_HANDLES.length];
  return notes ? `${notes} ${handle}` : handle;
}
