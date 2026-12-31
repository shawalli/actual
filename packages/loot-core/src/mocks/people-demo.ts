// fork: people (fork-only file)
//
// Seeds the demo budget with people handles in notes, so the legacy review can be
// tried out without typing notes by hand. It's called from one place in
// `budget.ts` (`getTagNotes`), and it's stateless: whether a transaction gets a
// handle comes from a hash of its details, never from `random()`. Calling
// `random()` here would shift the demo's random sequence for everything
// generated after it.
//
// Playwright runs (e2e and visual regression) leave notes as they are, since
// their snapshots depend on them.
import * as monthUtils from '#shared/months';
import * as Platform from '#shared/platform';
import type { Handlers } from '#types/handlers';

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
 * Appends a demo person handle to `notes` for some transactions. Returns `notes`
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

// Registered (non-legacy) people and families, so reports have people to split
// by while the DEMO_HANDLES above are left for the legacy review to migrate.
const DEMO_PEOPLE = [
  { handle: 'alice', firstName: 'Alice', lastName: 'Nguyen', color: '#1976D2' },
  { handle: 'ben', firstName: 'Ben', lastName: 'Nguyen', color: '#388E3C' },
  { handle: 'priya', firstName: 'Priya', lastName: 'Rivera', color: '#C2185B' },
  { handle: 'marco', firstName: 'Marco', lastName: 'Rivera', color: '#F57C00' },
  { handle: 'sam', firstName: 'Sam', lastName: 'Ortiz', color: '#7B1FA2' },
];

const DEMO_FAMILIES = [
  { handle: 'nguyens', lastName: 'Nguyen', members: ['alice', 'ben'] },
  { handle: 'riveras', lastName: 'Rivera', members: ['priya', 'marco'] },
];

/** Creates the registered demo people and families. Not under Playwright. */
export async function insertDemoPeople(handlers: Handlers) {
  if (Platform.isPlaywright) return;

  const ids = new Map<string, string>();
  for (const person of DEMO_PEOPLE) {
    const created = await handlers['people-create']({
      kind: 'person',
      ...person,
    });
    ids.set(person.handle, created.id);
  }
  for (const family of DEMO_FAMILIES) {
    await handlers['people-create']({
      kind: 'family',
      handle: family.handle,
      lastName: family.lastName,
      memberIds: family.members.flatMap(handle => ids.get(handle) ?? []),
    });
  }
}

// Notes for the extra transactions. They mix registered people, a family, two
// people on one note, and legacy handles that still need migrating.
const EXTRA_NOTES: Array<{ category: string; notes: string }> = [
  { category: 'Gift', notes: '#gift @alice' },
  { category: 'Gift', notes: '#gift @ben' },
  { category: 'Gift', notes: '#gift @nguyens' },
  { category: 'Gift', notes: '#gift @alice @ben' },
  { category: 'Gift', notes: '#gift @priya' },
  { category: 'Gift', notes: '#gift @riveras' },
  { category: 'Gift', notes: '#gift @marco @sam' },
  { category: 'Gift', notes: '#gift @sam' },
  { category: 'Gift', notes: '#gift @maryann' },
  { category: 'Gift', notes: '#gift @dave' },
  { category: 'Gift', notes: '#gift @joejanesmith' },
  { category: 'Gift', notes: '#gift #splurge @alice @priya @sam' },
  { category: 'Restaurants', notes: '#dining-out @alice @ben' },
  { category: 'Restaurants', notes: '#dining-out @riveras' },
  { category: 'Restaurants', notes: '#dining-out @sam @dave' },
  { category: 'Entertainment', notes: '#entertainment @ben' },
  { category: 'Entertainment', notes: '#entertainment @nguyens @riveras' },
  { category: 'Entertainment', notes: '#entertainment @bobandsue' },
  { category: 'Food', notes: '#groceries @priya' },
  { category: 'Food', notes: '#groceries' },
];

/**
 * Extra, fixed transactions that mention the demo people, so reports have
 * something to show. Stateless like `withDemoPeople`: no `random()`. Returns
 * nothing under Playwright.
 */
export function demoPeopleTransactions({
  accountId,
  payeeId,
  categoryIds,
}: {
  accountId: string;
  payeeId: string;
  categoryIds: Record<string, string>;
}) {
  if (Platform.isPlaywright) return [];

  // Four times around, so every month has several, with odd cents so that
  // splitting between people has something to round
  return Array.from({ length: EXTRA_NOTES.length * 4 }, (_, i) => {
    const { category, notes } = EXTRA_NOTES[i % EXTRA_NOTES.length];
    return {
      amount: -(2500 + ((i * 1373) % 7000) + 1 + (i % 3)),
      payee: payeeId,
      account: accountId,
      date: monthUtils.subDays(monthUtils.currentDay(), 2 + i * 2),
      category: categoryIds[category],
      notes,
    };
  });
}
