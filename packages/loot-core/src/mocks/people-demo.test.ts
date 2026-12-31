// fork: people-tags (fork-only file)
import { extractPeopleFromText } from '#shared/people';

import { withDemoPeople } from './people-demo';

const calls = Array.from({ length: 400 }, (_, i) => [
  'Publix',
  'Food',
  -(i * 137),
  'HSBC',
]);

describe('withDemoPeople', () => {
  it('is stateless: the same details give the same notes', () => {
    const first = calls.map(args => withDemoPeople('#groceries', ...args));
    const second = calls.map(args => withDemoPeople('#groceries', ...args));

    expect(second).toEqual(first);
  });

  it('adds a handle to some transactions and leaves the rest alone', () => {
    const results = calls.map(args => withDemoPeople('#groceries', ...args));
    const seeded = results.filter(notes => notes !== '#groceries');

    expect(seeded.length).toBeGreaterThan(10);
    expect(seeded.length).toBeLessThan(calls.length / 4);
    for (const notes of seeded) {
      expect(notes.startsWith('#groceries @')).toBe(true);
    }
  });

  it('adds handles the people grammar recognises, and keeps existing tags', () => {
    const seeded = calls
      .map(args => withDemoPeople('#gift #splurge', ...args))
      .filter(notes => notes !== '#gift #splurge');

    for (const notes of seeded) {
      expect(extractPeopleFromText(notes)).toHaveLength(1);
      expect(notes).toContain('#gift #splurge');
    }
  });

  it('seeds every kind of handle somewhere', () => {
    const handles = new Set(
      calls
        .map(args => extractPeopleFromText(withDemoPeople('', ...args))[0])
        .filter(Boolean),
    );

    expect(handles).toEqual(
      new Set([
        'joejanesmith',
        'bobandsue',
        'JoeJaneSmith',
        'maryann',
        'dave',
        'jane-smith',
        'j.smith',
      ]),
    );
  });

  it('uses the handle alone when there are no other notes', () => {
    const bare = calls.map(args => withDemoPeople('', ...args)).filter(Boolean);

    expect(bare.length).toBeGreaterThan(0);
    for (const notes of bare) {
      expect(notes).toMatch(/^@\S+$/);
    }
  });
});
