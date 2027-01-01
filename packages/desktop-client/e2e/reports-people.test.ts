// fork: people-reports (fork-only file)
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { AccountPage } from './page-models/account-page';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';

// A report amount cell, e.g. "-5.00" or "-1,234.50"
const AMOUNT = /^-?[\d,]+\.\d{2}$/;

test.describe('People reports', () => {
  let page: Page;
  let navigation: Navigation;

  test.beforeEach(async ({ browser }) => {
    // browser.newPage does not inherit the configured context's user agent.
    // Use Actual's fixed demo dates so the seeded transactions stay in range.
    page = await browser.newPage({ userAgent: 'playwright' });
    navigation = new Navigation(page);
    const configurationPage = new ConfigurationPage(page);

    await page.goto('/');
    await configurationPage.createTestFile();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  async function addPeople(
    people: string[],
    families: { name: string; members: string[] }[] = [],
    hidden: string[] = [],
  ) {
    const peoplePage = await navigation.goToPeoplePage();
    for (const first of people) {
      await peoplePage.addPerson({ first });
    }
    for (const family of families) {
      await peoplePage.addFamily(family);
    }
    for (const first of hidden) {
      await peoplePage.runSelectionAction(first, /^Hide/);
      await expect(peoplePage.row(first)).toHaveCount(0);
    }
  }

  async function addTransactions(
    transactions: { debit: string; payee: string; notes: string }[],
  ) {
    const accountPage = await navigation.goToAccountPage(
      'Capital One Checking',
    );
    for (const transaction of transactions) {
      await accountPage.createSingleTransaction({
        ...transaction,
        category: 'General',
      });
    }
  }

  async function selectDimension(
    label: 'Split:' | 'Series:',
    dimension: string,
  ) {
    const row = page.getByText(label, { exact: true }).locator('..');
    // The scope picker, when present, is a second button in the row
    await row.getByRole('button').first().click();
    await page.getByRole('button', { name: dimension, exact: true }).click();
    await expect(
      row.getByRole('button', { name: dimension, exact: true }),
    ).toBeVisible();
  }

  async function openCustomReport(split: string, series?: string) {
    const reportsPage = await navigation.goToReportsPage();
    await reportsPage.waitToLoad();
    const customReportPage = await reportsPage.goToCustomReportPage();
    await selectDimension('Split:', split);
    if (series) {
      await selectDimension('Series:', series);
    }
    await customReportPage.selectViz('Data Table');
    return customReportPage;
  }

  /** Picks `handle` in a people scope popover and applies it. */
  async function pickScope(
    kind: 'people' | 'families',
    handle: string,
    scopeTrigger?: RegExp,
  ) {
    await page
      .getByRole('button', {
        name:
          scopeTrigger ??
          (kind === 'people' ? /^People scope:/ : /^Family scope:/),
      })
      .click();
    const popover = page.getByTestId('people-scope-popover');
    await popover
      .getByRole('textbox', {
        name: kind === 'people' ? 'Search people' : 'Search families',
      })
      .fill(handle);
    await popover
      .getByRole('button', { name: `@${handle}` })
      .first()
      .click();
    await popover.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(popover).toBeHidden();
  }

  function row(name: string) {
    return page.getByTestId(`report-row-${name}`);
  }

  /** The row's Total cell, the first amount in it. */
  function total(name: string) {
    return row(name).getByText(AMOUNT).first();
  }

  async function totalCents(name: string) {
    await expect(total(name)).toBeVisible();
    const text = (await total(name).textContent()) ?? '';
    return Math.round(parseFloat(text.replaceAll(',', '')) * 100);
  }

  async function toggleOption(name: string) {
    await page.getByRole('button', { name: 'Options', exact: true }).click();
    await page.getByRole('button', { name, exact: true }).click();
    await page.keyboard.press('Escape');
  }

  test('splits a note evenly between people, down to the cent', async () => {
    test.setTimeout(120_000);
    await addPeople(['Alice', 'Bob', 'Carol']);
    await addTransactions([
      { debit: '10.01', payee: 'Gift Shop', notes: 'present @alice @bob' },
      { debit: '6.00', payee: 'Toy Shop', notes: 'toy @carol' },
    ]);

    await openCustomReport('Person');

    await expect(total('@carol')).toHaveText('-6.00');
    const alice = await totalCents('@alice');
    const bob = await totalCents('@bob');
    // The odd cent goes to one of them and the shares sum back to the note
    expect(alice + bob).toBe(-1001);
    expect([alice, bob].sort((a, b) => a - b)).toEqual([-501, -500]);
  });

  test('counts a family handle and its members in the Family and Person dimensions', async () => {
    test.setTimeout(120_000);
    await addPeople(
      ['Alice', 'Bob', 'Carol'],
      [
        { name: 'Smith', members: ['@alice', '@bob'] },
        { name: 'Jones', members: ['@alice', '@carol'] },
      ],
    );
    await addTransactions([
      { debit: '12.00', payee: 'Rent', notes: 'rent @smith-family' },
      { debit: '9.00', payee: 'Lunch', notes: 'lunch @alice' },
      { debit: '8.00', payee: 'Coffee', notes: 'coffee @carol' },
    ]);

    await openCustomReport('Family');

    // @smith-family: 12.00 + half of Alice's 9.00. @jones-family: the other
    // half of Alice's 9.00 + Carol's 8.00.
    await expect(total('@smith-family')).toHaveText('-16.50');
    await expect(total('@jones-family')).toHaveText('-12.50');

    // In the Person dimension the family handle expands to its members
    await selectDimension('Split:', 'Person');
    await expect(total('@alice')).toHaveText('-15.00');
    await expect(total('@bob')).toHaveText('-6.00');
    await expect(total('@carol')).toHaveText('-8.00');
    await expect(row('@smith-family')).toHaveCount(0);
  });

  test('moves out-of-scope and hidden people to "Other people"', async () => {
    test.setTimeout(120_000);
    await addPeople(['Alice', 'Bob', 'Carol'], [], ['Bob']);
    await addTransactions([
      { debit: '10.00', payee: 'Gift Shop', notes: 'present @alice @bob' },
      { debit: '6.00', payee: 'Toy Shop', notes: 'toy @carol' },
    ]);

    await openCustomReport('Person');

    // Bob is hidden, so his half of the shared note goes to Other people
    await expect(total('@alice')).toHaveText('-5.00');
    await expect(total('@carol')).toHaveText('-6.00');
    await expect(total('Other people')).toHaveText('-5.00');
    await expect(row('@bob')).toHaveCount(0);

    await pickScope('people', 'alice');
    await expect(
      page.getByRole('button', { name: 'People scope: @alice' }),
    ).toBeVisible();
    await expect(total('@alice')).toHaveText('-5.00');
    await expect(total('Other people')).toHaveText('-11.00');
    await expect(row('@carol')).toHaveCount(0);

    // Placeholder buckets drill down without a people filter
    await total('Other people').click();
    await page.waitForURL('**/accounts');
    const accountPage = new AccountPage(page);
    await expect(accountPage.transactionTable).toBeVisible();
    await expect(page.getByText(/has people/)).toHaveCount(0);
  });

  test('toggles the "No person" bucket and drills down by person', async () => {
    test.setTimeout(120_000);
    await addPeople(['Alice', 'Bob']);
    await addTransactions([
      { debit: '10.00', payee: 'Shop A', notes: 'a @alice' },
      { debit: '20.00', payee: 'Shop B', notes: 'b @bob' },
      { debit: '30.00', payee: 'Shop C', notes: 'c @alice @bob' },
    ]);

    await openCustomReport('Person');

    // The demo budget has plenty of transactions without people
    await expect(row('No person')).toBeVisible();
    await toggleOption('Show transactions without people');
    await expect(row('No person')).toHaveCount(0);
    await expect(row('@alice')).toBeVisible();
    await toggleOption('Show transactions without people');
    await expect(row('No person')).toBeVisible();

    // Alice: 10.00 + half of 30.00
    await expect(total('@alice')).toHaveText('-25.00');
    await expect(total('@bob')).toHaveText('-35.00');

    await total('@alice').click();
    await page.waitForURL('**/accounts');
    const accountPage = new AccountPage(page);
    const payees = accountPage.transactionTable.getByTestId('payee');
    await expect(payees.filter({ hasText: 'Shop A' })).toHaveCount(1);
    await expect(payees.filter({ hasText: 'Shop C' })).toHaveCount(1);
    await expect(payees.filter({ hasText: 'Shop B' })).toHaveCount(0);
    await expect(page.getByText(/has people/).first()).toBeVisible();

    // The "No person" bucket has no filter, so nothing narrows the list
    await openCustomReport('Person');
    await total('No person').click();
    await page.waitForURL('**/accounts');
    await expect(accountPage.transactionTable).toBeVisible();
    await expect(page.getByText(/has people/)).toHaveCount(0);
  });

  test('saves the split, series and people scopes with the report', async () => {
    test.setTimeout(120_000);
    await addPeople(
      ['Alice', 'Bob'],
      [{ name: 'Team', members: ['@alice', '@bob'] }],
    );
    await addTransactions([
      { debit: '10.00', payee: 'Gift Shop', notes: 'present @alice @bob' },
    ]);

    await openCustomReport('Person', 'Family');
    await pickScope('people', 'alice');
    await pickScope('families', 'team-family');
    await expect(
      page.getByRole('button', { name: 'People scope: @alice' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Family scope: @team-family' }),
    ).toBeVisible();

    await page.getByRole('button', { name: /^Unsaved report/ }).click();
    await page.getByRole('button', { name: 'Save new report' }).click();
    await page
      .getByRole('textbox', { name: 'Report Name' })
      .fill('People report');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(
      page.getByRole('button', { name: /^People report/ }),
    ).toBeVisible();

    // The dashboard card renders for the saved report
    const reportsPage = await navigation.goToReportsPage();
    await reportsPage.waitToLoad();
    const card = page
      .getByTestId('reports-page')
      .getByRole('button')
      .filter({ has: page.getByRole('heading', { name: 'People report' }) });
    await expect(async () => {
      const gridItems = page
        .getByTestId('reports-page')
        .locator('.react-grid-item');
      const count = await gridItems.count();
      for (let i = count - 1; i >= 0; i--) {
        await gridItems.nth(i).scrollIntoViewIfNeeded();
        if (await card.isVisible()) break;
      }
      await expect(card).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await expect(
      page.getByText('Something went wrong loading this section.'),
    ).toHaveCount(0);

    // Reopening it restores the dimensions and both scopes
    await Promise.all([page.waitForURL(/\/reports\/custom\/.+/), card.click()]);
    const splitRow = page.getByText('Split:', { exact: true }).locator('..');
    const seriesRow = page.getByText('Series:', { exact: true }).locator('..');
    await expect(
      splitRow.getByRole('button', { name: 'Person', exact: true }),
    ).toBeVisible();
    await expect(
      seriesRow.getByRole('button', { name: 'Family', exact: true }),
    ).toBeVisible();
    await expect(
      splitRow.getByRole('button', { name: 'People scope: @alice' }),
    ).toBeVisible();
    await expect(
      seriesRow.getByRole('button', { name: 'Family scope: @team-family' }),
    ).toBeVisible();
    await expect(row('@team-family')).toBeVisible();
  });
});
