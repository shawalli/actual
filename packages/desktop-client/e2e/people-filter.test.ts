// fork: people (fork-only file)
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import type { AccountPage } from './page-models/account-page';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';
import { PeopleFilter } from './page-models/people-filter';

test.describe('People filters', () => {
  let page: Page;
  let navigation: Navigation;
  let accountPage: AccountPage;
  let filter: PeopleFilter;

  // Payee names stand in for each note, so rows are easy to tell apart
  const notes = {
    Jane: 'lunch @jane-smith ok',
    Joe: 'gas @joe-smith ok',
    Family: 'rent @smith-family ok',
    Dave: 'dinner @dave-jones ok',
    Shouting: 'lunch @JANE-SMITH ok',
    Nobody: 'no people here #lunch',
  };

  function payeeRow(payee: string) {
    return accountPage.transactionTableRow.filter({
      has: page.getByTestId('payee').getByText(payee, { exact: true }),
    });
  }

  // Each seeded transaction is either shown exactly once or not at all
  async function expectPayees(expected: string[]) {
    for (const payee of Object.keys(notes)) {
      await expect(payeeRow(payee)).toHaveCount(
        expected.includes(payee) ? 1 : 0,
      );
    }
  }

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    navigation = new Navigation(page);
    const configurationPage = new ConfigurationPage(page);

    await page.goto('/');
    await configurationPage.createTestFile();

    const peoplePage = await navigation.goToPeoplePage();
    await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });
    await peoplePage.addPerson({ first: 'Joe', last: 'Smith' });
    await peoplePage.addPerson({ first: 'Dave', last: 'Jones' });
    await peoplePage.addFamily({
      name: 'Smith',
      members: ['@jane-smith', '@joe-smith'],
    });

    accountPage = await navigation.goToAccountPage('Ally Savings');
    for (const [payee, note] of Object.entries(notes)) {
      await accountPage.createSingleTransaction({ payee, notes: note });
    }
    await expectPayees(Object.keys(notes));

    filter = new PeopleFilter(page, accountPage);
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test.describe('has people', () => {
    test("matches only that person's own handle, whatever its casing", async () => {
      await filter.apply('has people', ['jane-smith']);

      await expectPayees(['Jane', 'Shouting']);
    });

    test('does not expand a family handle up to its members', async () => {
      await filter.apply('has people', ['jane-smith']);

      await expectPayees(['Jane', 'Shouting']);
      await expect(page.getByText('rent @smith-family')).toHaveCount(0);
    });

    test('requires every selected person', async () => {
      await filter.apply('has people', ['jane-smith', 'dave-jones']);

      await expectPayees([]);
    });

    test('shows the filter in the applied filters and removes it', async () => {
      await filter.apply('has people', ['dave-jones']);
      await expectPayees(['Dave']);
      await expect(page.getByText('has people')).toBeVisible();

      await accountPage.removeFilter(0);
      await expectPayees(Object.keys(notes));
    });

    test("suggests a family's members, and every member at once", async () => {
      await filter.open('has people');
      await filter.type('smith-family');

      await expect(filter.suggestion('Jane Smith, Smith member')).toBeVisible();
      await expect(filter.suggestion('Joe Smith, Smith member')).toBeVisible();
      await expect(filter.suggestion('Add all Smith members')).toBeVisible();
      // The family itself is never a value of this editor
      await expect(filter.suggestion('@smith-family')).toHaveCount(0);

      await filter.suggestion('Add all Smith members').click();
      await filter.submit();

      // Both members are required, and no note mentions both
      await expectPayees([]);
    });

    test('does not suggest a person again once selected', async () => {
      await filter.open('has people');
      await filter.type('jane');
      await filter.suggestion('@jane-smith').first().click();
      await filter.type('jane');
      // Only the selected chip remains, not a second suggestion
      await expect(filter.suggestion('@jane-smith')).toHaveCount(1);
    });
  });

  test.describe('has families', () => {
    test("matches the family handle and every member's handle", async () => {
      await filter.apply('has families', ['smith-family']);

      await expectPayees(['Jane', 'Joe', 'Family', 'Shouting']);
    });

    test('suggests the families a person belongs to', async () => {
      await filter.open('has families');
      await filter.type('jane');

      await expect(filter.suggestion('Smith, via Jane Smith')).toBeVisible();
    });

    test('hints that a person is in no family', async () => {
      await filter.open('has families');
      await filter.type('dave');

      const hint = filter.suggestion("Dave Jones isn't in a family");
      await expect(hint).toBeVisible();
      await expect(hint).toHaveAttribute('aria-disabled', 'true');
    });

    test('never suggests a person as a family value', async () => {
      await filter.open('has families');
      await filter.type('jane');

      await expect(filter.suggestion('@jane-smith')).toHaveCount(0);
    });
  });

  test.describe('clicking a chip', () => {
    test('filters by that person', async () => {
      await accountPage.transactionTableRow
        .filter({ hasText: 'Dave' })
        .getByTestId('notes')
        .getByRole('button', { name: '@dave-jones' })
        .click();

      await expectPayees(['Dave']);
      await expect(page.getByText('has people')).toBeVisible();
    });

    test('filters by that family', async () => {
      await accountPage.transactionTableRow
        .filter({ hasText: 'Family' })
        .getByTestId('notes')
        .getByRole('button', { name: /@smith-family/ })
        .click();

      await expectPayees(['Jane', 'Joe', 'Family', 'Shouting']);
      await expect(page.getByText('has families')).toBeVisible();
    });

    test('matches a chip typed in a different casing', async () => {
      await accountPage.transactionTableRow
        .filter({ hasText: 'Shouting' })
        .getByTestId('notes')
        .getByRole('button', { name: '@JANE-SMITH' })
        .click();

      await expectPayees(['Jane', 'Shouting']);
    });
  });

  test.describe('after changes in the People pane', () => {
    test('a family filter follows membership changes', async () => {
      await filter.apply('has families', ['smith-family']);
      await expectPayees(['Jane', 'Joe', 'Family', 'Shouting']);

      const peoplePage = await navigation.goToPeoplePage();
      await peoplePage.familiesTab.click();
      await peoplePage
        .row('smith-family')
        .getByRole('button', { name: 'Jane Smith, Joe Smith' })
        .click();
      // A selected member is a chip; pressing it removes the member
      const membersDialog = page.getByRole('dialog');
      await membersDialog.getByRole('button', { name: '@jane-smith' }).click();
      // Removing the chip can leave focus outside the popover, where Escape
      // does nothing, so refocus it and keep pressing until it is closed
      await expect(async () => {
        if (await membersDialog.count()) {
          await membersDialog.getByRole('combobox').first().focus();
        }
        await page.keyboard.press('Escape');
        await expect(membersDialog).toHaveCount(0, { timeout: 1000 });
      }).toPass();

      accountPage = await navigation.goToAccountPage('Ally Savings');
      filter = new PeopleFilter(page, accountPage);
      await filter.apply('has families', ['smith-family']);
      await expectPayees(['Joe', 'Family']);
    });

    test('a saved person filter survives a handle rename', async () => {
      const peoplePage = await navigation.goToPeoplePage();
      await peoplePage.setHandle('Dave', 'davey');
      await peoplePage.confirmRename(1);

      accountPage = await navigation.goToAccountPage('Ally Savings');
      filter = new PeopleFilter(page, accountPage);
      await filter.apply('has people', ['davey']);
      await expectPayees(['Dave']);
    });
  });
});
