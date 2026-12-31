// fork: people (fork-only file)
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';
import type { PeoplePage } from './page-models/people-page';

test.describe('People pane', () => {
  let page: Page;
  let navigation: Navigation;
  let peoplePage: PeoplePage;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    navigation = new Navigation(page);
    const configurationPage = new ConfigurationPage(page);

    await page.goto('/');
    await configurationPage.createTestFile();

    peoplePage = await navigation.goToPeoplePage();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test.describe('people', () => {
    test('starts empty', async () => {
      await expect(page.getByText('No people')).toBeVisible();
    });

    test('adds a person with a generated handle', async () => {
      await peoplePage.addPerson({ first: 'Mary Ann', last: "O'Brien" });

      const row = peoplePage.row('mary-ann-obrien');
      await expect(row).toHaveCount(1);
      await expect(row.getByTestId('first')).toHaveText('Mary Ann');
      await expect(row.getByTestId('last')).toHaveText("O'Brien");
      await expect(row.getByTestId('handle')).toHaveText('@mary-ann-obrien');
    });

    test('previews the generated handle while typing', async () => {
      await peoplePage.openPersonForm();
      await peoplePage.form.getByLabel('First name').fill('Jane');
      await peoplePage.form.getByLabel('Last name').fill('Smith');
      await expect(
        peoplePage.form.getByLabel('Handle', { exact: true }),
      ).toHaveAttribute('placeholder', '@jane-smith');
    });

    test('accepts a custom handle, including periods', async () => {
      await peoplePage.addPerson({
        first: 'Jane',
        last: 'Smith',
        handle: 'j.smith',
      });

      await expect(peoplePage.handleCell('Jane')).toHaveText('@j.smith');
    });

    test('rejects a duplicate handle whatever its casing', async () => {
      await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });

      await peoplePage.openPersonForm();
      await peoplePage.form.getByLabel('First name').fill('Jane');
      await peoplePage.form.getByLabel('Last name').fill('Smith');
      await expect(
        page.getByText('@jane-smith is already taken.'),
      ).toBeVisible();
      await expect(peoplePage.form.getByTestId('add-button')).toBeDisabled();

      await peoplePage.form
        .getByLabel('Handle', { exact: true })
        .fill('JANE-Smith');
      await expect(peoplePage.form.getByTestId('add-button')).toBeDisabled();
    });

    test('rejects an invalid handle', async () => {
      await peoplePage.openPersonForm();
      await peoplePage.form.getByLabel('First name').fill('Jane');
      await peoplePage.form
        .getByLabel('Handle', { exact: true })
        .fill('not valid!');
      await expect(
        page.getByText(
          'Handles can use letters, numbers, hyphens and periods.',
        ),
      ).toBeVisible();
      await expect(peoplePage.form.getByTestId('add-button')).toBeDisabled();
    });

    test('renaming a handle no note uses applies without a confirmation', async () => {
      await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });

      await peoplePage.setHandle('Jane', 'janey');
      await expect(peoplePage.handleCell('Jane')).toHaveText('@janey');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test('resets a custom handle back to the generated one', async () => {
      await peoplePage.addPerson({
        first: 'Jane',
        last: 'Smith',
        handle: 'janey',
      });
      await expect(peoplePage.handleCell('Jane')).toHaveText('@janey');

      await peoplePage
        .row('Jane')
        .getByRole('button', { name: 'Reset handle to @jane-smith' })
        .click();
      await expect(peoplePage.handleCell('Jane')).toHaveText('@jane-smith');
    });

    test('changing the name regenerates a generated handle, not a custom one', async () => {
      await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });
      await peoplePage.addPerson({
        first: 'Joe',
        last: 'Smith',
        handle: 'joe',
      });

      const jane = peoplePage.row('Jane');
      await jane.getByTestId('last').click();
      await jane.getByTestId('last').getByRole('textbox').fill('Jones');
      await page.keyboard.press('Enter');
      await expect(peoplePage.handleCell('Jane')).toHaveText('@jane-jones');

      const joe = peoplePage.row('Joe');
      await joe.getByTestId('last').click();
      await joe.getByTestId('last').getByRole('textbox').fill('Jones');
      await page.keyboard.press('Enter');
      await expect(peoplePage.handleCell('Joe')).toHaveText('@joe');
    });

    test('filters the list by name, handle and description', async () => {
      await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });
      await peoplePage.addPerson({
        first: 'Dave',
        last: 'Jones',
        description: 'neighbour',
      });

      await peoplePage.searchFor('jane');
      await expect(peoplePage.rows).toHaveCount(1);

      await peoplePage.searchFor('@dave-jones');
      await expect(peoplePage.rows).toHaveCount(1);
      await expect(peoplePage.row('Dave')).toHaveCount(1);

      await peoplePage.searchFor('neighbour');
      await expect(peoplePage.row('Dave')).toHaveCount(1);

      await peoplePage.searchFor('asdfasdf-nonsense');
      await expect(page.getByText('No people')).toBeVisible();
    });

    test('hides and unhides a person', async () => {
      await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });

      await peoplePage.runSelectionAction('Jane', /^Hide/);
      await expect(peoplePage.row('Jane')).toHaveCount(0);

      await peoplePage.toggleHidden(true);
      await expect(peoplePage.row('Jane')).toHaveCount(1);

      await peoplePage.runSelectionAction('Jane', /^Unhide/);
      await peoplePage.toggleHidden(false);
      await expect(peoplePage.row('Jane')).toHaveCount(1);
    });

    test('deletes a person', async () => {
      await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });
      await peoplePage.addPerson({ first: 'Dave', last: 'Jones' });

      await peoplePage.runSelectionAction('Jane', /^Delete/);
      await expect(peoplePage.row('Jane')).toHaveCount(0);
      await expect(peoplePage.row('Dave')).toHaveCount(1);
    });

    test('keeps people after a reload', async () => {
      await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });
      await page.reload();
      await expect(peoplePage.row('Jane')).toHaveCount(1);
    });
  });

  test.describe('families', () => {
    test.beforeEach(async () => {
      await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });
      await peoplePage.addPerson({ first: 'Joe', last: 'Smith' });
    });

    test('adds a family with members and a generated handle', async () => {
      await peoplePage.addFamily({
        name: 'Smith',
        members: ['@jane-smith', '@joe-smith'],
      });

      const row = peoplePage.row('smith-family');
      await expect(row).toHaveCount(1);
      await expect(row.getByTestId('handle')).toHaveText('@smith-family');
      await expect(row).toContainText('Jane Smith, Joe Smith');
    });

    test("shows a person's family in the People tab", async () => {
      await peoplePage.addFamily({ name: 'Smith', members: ['@jane-smith'] });

      await peoplePage.peopleTab.click();
      await expect(peoplePage.row('Jane').getByTestId('family')).toHaveText(
        'Smith',
      );
      await expect(peoplePage.row('Joe').getByTestId('family')).toHaveText('');
    });

    test('changes the members of a family', async () => {
      await peoplePage.addFamily({ name: 'Smith', members: ['@jane-smith'] });

      const row = peoplePage.row('smith-family');
      await row.getByRole('button', { name: 'Jane Smith' }).click();
      await page.getByPlaceholder('Choose members').fill('@joe-smith');
      await page
        .getByRole('button', { name: '@joe-smith', exact: true })
        .click();
      await page.keyboard.press('Escape');

      await expect(row).toContainText('Jane Smith, Joe Smith');
    });

    test('a family cannot contain another family', async () => {
      await peoplePage.addFamily({ name: 'Smith' });
      await peoplePage.addFamily({ name: 'Jones' });

      await peoplePage
        .row('jones-family')
        .getByRole('button', { name: 'No members' })
        .click();
      await page.getByPlaceholder('Choose members').fill('smith');
      // Scoped to the members popover: the table's own color chip has the same name
      await expect(
        page.getByRole('dialog').getByRole('button', { name: '@smith-family' }),
      ).toHaveCount(0);
    });

    test('offers free handles when a second family has the same name', async () => {
      await peoplePage.addFamily({ name: 'Smith' });

      await peoplePage.openFamilyForm();
      await peoplePage.form.getByLabel('Family name').fill('Smith');
      await expect(
        page.getByText(
          '@smith-family is already taken. Pick another handle or type one.',
        ),
      ).toBeVisible();
      await expect(peoplePage.form.getByTestId('add-button')).toBeDisabled();

      await page.getByRole('button', { name: '@smith-family-2' }).click();
      await peoplePage.form.getByTestId('add-button').click();
      await peoplePage.closeForm();

      await expect(peoplePage.handleCell('smith-family-2')).toHaveText(
        '@smith-family-2',
      );
    });

    test('families and people share one handle namespace', async () => {
      await peoplePage.addPerson({ first: 'Smiths', handle: 'smiths' });

      await peoplePage.openFamilyForm();
      await peoplePage.form.getByLabel('Family name').fill('Smiths');
      await peoplePage.form
        .getByLabel('Handle', { exact: true })
        .fill('smiths');
      await expect(page.getByText('@smiths is already taken.')).toBeVisible();
      await expect(peoplePage.form.getByTestId('add-button')).toBeDisabled();
    });

    test('deleting a family leaves its members', async () => {
      await peoplePage.addFamily({ name: 'Smith', members: ['@jane-smith'] });

      await peoplePage.runSelectionAction('smith-family', /^Delete/);
      await expect(page.getByText('No families')).toBeVisible();

      await peoplePage.peopleTab.click();
      await expect(peoplePage.row('Jane')).toHaveCount(1);
      await expect(peoplePage.row('Jane').getByTestId('family')).toHaveText('');
    });
  });
});
