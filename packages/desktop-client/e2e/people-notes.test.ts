// fork: people (fork-only file)
//
// Notes that mention people. Deliberately separate from transactions.test.ts:
// these only cover `@handle` chips, never `#tags`.
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import type { AccountPage } from './page-models/account-page';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';
import type { PeoplePage } from './page-models/people-page';

test.describe('People in notes', () => {
  let page: Page;
  let navigation: Navigation;
  let accountPage: AccountPage;
  let peoplePage: PeoplePage;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    navigation = new Navigation(page);
    const configurationPage = new ConfigurationPage(page);

    await page.goto('/');
    await configurationPage.createTestFile();

    peoplePage = await navigation.goToPeoplePage();
    await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });
    await peoplePage.addFamily({ name: 'Smith', members: ['@jane-smith'] });

    accountPage = await navigation.goToAccountPage('Ally Savings');
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('renders @handles as chips', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'lunch with @jane-smith today',
    });

    const notes = accountPage.getNthTransaction(0).notes;
    await expect(notes).toHaveText('lunch with @jane-smith today');
    await expect(
      notes.getByRole('button', { name: '@jane-smith', exact: true }),
    ).toBeVisible();
  });

  test('keeps the casing typed in the note', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'with @JANE-Smith ok',
    });

    const notes = accountPage.getNthTransaction(0).notes;
    await expect(
      notes.getByRole('button', { name: '@JANE-Smith', exact: true }),
    ).toBeVisible();
  });

  test('renders a family handle as a chip with a family icon', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'dinner with @smith-family ok',
    });

    const chip = accountPage
      .getNthTransaction(0)
      .notes.getByRole('button', { name: /@smith-family/ });
    await expect(chip).toBeVisible();
    await expect(chip.getByLabel('Family')).toBeVisible();
  });

  test('a person chip has no family icon', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'with @jane-smith ok',
    });

    const chip = accountPage
      .getNthTransaction(0)
      .notes.getByRole('button', { name: '@jane-smith' });
    await expect(chip.getByLabel('Family')).toHaveCount(0);
  });

  test('still renders a handle nobody has been created for', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'with @stranger ok',
    });

    const notes = accountPage.getNthTransaction(0).notes;
    await expect(
      notes.getByRole('button', { name: '@stranger', exact: true }),
    ).toBeVisible();

    // There is no row to filter on, so pressing the chip does nothing
    await notes.getByRole('button', { name: '@stranger', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Delete filter' }),
    ).toHaveCount(0);
  });

  test('keeps emails and URLs as plain text', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'mail me@example.com or see example.com/@jane-smith',
    });

    const notes = accountPage.getNthTransaction(0).notes;
    await expect(notes).toContainText('me@example.com');
    await expect(notes.getByRole('button', { name: /@example/ })).toHaveCount(
      0,
    );
    await expect(
      notes.getByRole('button', { name: /@jane-smith/ }),
    ).toHaveCount(0);
  });

  test('@@ escapes a literal @handle', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'literal @@jane-smith here',
    });

    const notes = accountPage.getNthTransaction(0).notes;
    await expect(notes).toHaveText('literal @jane-smith here');
    await expect(
      notes.getByRole('button', { name: /@jane-smith/ }),
    ).toHaveCount(0);
  });

  test('trailing punctuation ends the handle', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'lunch with @jane-smith. Thanks',
    });

    const notes = accountPage.getNthTransaction(0).notes;
    await expect(
      notes.getByRole('button', { name: '@jane-smith', exact: true }),
    ).toBeVisible();
    await expect(notes).toHaveText(/lunch with @jane-smith ?\. Thanks/);
  });

  test('mixes people with #tags in one note', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: '#groceries for @jane-smith and @smith-family',
    });

    const notes = accountPage.getNthTransaction(0).notes;
    await expect(
      notes.getByRole('button', { name: '#groceries', exact: true }),
    ).toBeVisible();
    await expect(
      notes.getByRole('button', { name: '@jane-smith', exact: true }),
    ).toBeVisible();
    await expect(
      notes.getByRole('button', { name: /@smith-family/ }),
    ).toBeVisible();
  });

  test('removes one person from the notes with the chip button', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: '@jane-smith coffee with @smith-family',
    });

    const notes = accountPage.getNthTransaction(0).notes;
    const chip = notes.getByRole('button', {
      name: '@jane-smith',
      exact: true,
    });
    const remove = notes.getByRole('button', { name: 'Remove @jane-smith' });

    await expect(remove).toBeHidden();
    await chip.hover();
    await expect(remove).toBeVisible();
    await remove.click();

    await expect(notes).toHaveText('coffee with @smith-family');
    await expect(chip).toHaveCount(0);
    // Removing is not a click on the chip, so nothing gets filtered
    await expect(
      page.getByRole('button', { name: 'Delete filter' }),
    ).toHaveCount(0);
  });

  test.describe('@ autocomplete', () => {
    async function typeNote(text: string) {
      await accountPage.addNewTransactionButton.click();
      const cell = accountPage.newTransactionRow.getByTestId('notes');
      await cell.click();
      const input = cell.getByRole('combobox');
      await input.fill('');
      await input.pressSequentially(text);
      return input;
    }

    test('suggests people and families after @', async () => {
      await typeNote('@sm');

      await expect(
        page.getByRole('option', { name: /@jane-smith/ }),
      ).toBeVisible();
      await expect(
        page.getByRole('option', { name: /@smith-family/ }),
      ).toBeVisible();
    });

    test('matches on first or last name, not only the handle', async () => {
      await typeNote('@jane');
      await expect(
        page.getByRole('option', { name: /@jane-smith/ }),
      ).toBeVisible();

      await page.keyboard.press('Control+a');
      await page.keyboard.type('@Smith');
      await expect(
        page.getByRole('option', { name: /@jane-smith/ }),
      ).toBeVisible();
    });

    test('inserts the stored handle and a trailing space', async () => {
      const input = await typeNote('lunch @ja');

      await page.getByRole('option', { name: /@jane-smith/ }).click();
      await expect(input).toHaveValue('lunch @jane-smith ');
    });

    test('@@ does not open the list', async () => {
      await typeNote('@@ja');
      await expect(
        page.getByRole('option', { name: /@jane-smith/ }),
      ).toHaveCount(0);
    });

    test('an @ inside an email does not open the list', async () => {
      await typeNote('me@ja');
      await expect(
        page.getByRole('option', { name: /@jane-smith/ }),
      ).toHaveCount(0);
    });
  });

  test('renaming a handle rewrites the notes that mention it, and can be undone', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'lunch with @jane-smith ok',
    });
    await accountPage.createSingleTransaction({
      payee: 'Zeta Costco',
      notes: 'gas for @JANE-SMITH #car',
    });
    await accountPage.createSingleTransaction({
      payee: 'Zeta Target',
      notes: 'unrelated @dave ok',
    });

    peoplePage = await navigation.goToPeoplePage();
    await peoplePage.setHandle('Jane', 'janey');
    await peoplePage.confirmRename(2);
    await expect(peoplePage.handleCell('Jane')).toHaveText('@janey');

    accountPage = await navigation.goToAccountPage('Ally Savings');
    const rows = accountPage.transactionTableRow;
    await expect(
      rows.filter({ hasText: 'Zeta Market' }).getByTestId('notes'),
    ).toHaveText('lunch with @janey ok');
    await expect(
      rows.filter({ hasText: 'Zeta Costco' }).getByTestId('notes'),
    ).toHaveText('gas for @janey #car');
    await expect(
      rows.filter({ hasText: 'Zeta Target' }).getByTestId('notes'),
    ).toHaveText('unrelated @dave ok');

    // Undo takes the app back to the page where the rename was made, so the
    // account page is replaced by the People page, either before or after the
    // notes revert. Wait for that page, then check the notes from scratch.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(peoplePage.handleCell('Jane')).toHaveText('@jane-smith');

    accountPage = await navigation.goToAccountPage('Ally Savings');
    await expect(
      accountPage.transactionTableRow
        .filter({ hasText: 'Zeta Market' })
        .getByTestId('notes'),
    ).toHaveText('lunch with @jane-smith ok');
    await expect(
      accountPage.transactionTableRow
        .filter({ hasText: 'Zeta Costco' })
        .getByTestId('notes'),
    ).toHaveText('gas for @JANE-SMITH #car');
  });

  test('cancelling the rename confirmation leaves the notes alone', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'lunch with @jane-smith ok',
    });

    peoplePage = await navigation.goToPeoplePage();
    await peoplePage.setHandle('Jane', 'janey');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Cancel' })
      .click();
    await expect(peoplePage.handleCell('Jane')).toHaveText('@jane-smith');

    accountPage = await navigation.goToAccountPage('Ally Savings');
    await expect(accountPage.getNthTransaction(0).notes).toHaveText(
      'lunch with @jane-smith ok',
    );
  });

  test('discovering people turns unknown handles in notes into legacy rows to review', async () => {
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'dinner with @joejanesmith ok',
    });

    peoplePage = await navigation.goToPeoplePage();
    await expect(peoplePage.reviewTab).toHaveCount(0);

    await peoplePage.discoverPeople();
    await expect(peoplePage.reviewTab).toHaveText('Review (1)');
    await expect(peoplePage.row('joejanesmith')).toHaveCount(1);
  });
});
