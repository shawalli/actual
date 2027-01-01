// fork: people (fork-only file)
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';

test.describe('People in rules', () => {
  let page: Page;
  let navigation: Navigation;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    navigation = new Navigation(page);
    const configurationPage = new ConfigurationPage(page);

    await page.goto('/');
    await configurationPage.createTestFile();

    const peoplePage = await navigation.goToPeoplePage();
    await peoplePage.addPerson({ first: 'Jane', last: 'Smith' });
    await peoplePage.addPerson({ first: 'Joe', last: 'Smith' });
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('a has people condition applies the rule only to notes that mention that person', async () => {
    const rulesPage = await navigation.goToRulesPage();
    const editRuleModal = await rulesPage.createNewRule();
    await editRuleModal.fill({
      conditions: [{ field: 'notes', op: 'has people', value: '' }],
      actions: [{ field: 'category', value: 'General' }],
    });

    const row = await editRuleModal.getRow(editRuleModal.conditionList, 0);
    await row.getByRole('textbox').fill('jane');
    await page
      .getByRole('button', { name: '@jane-smith', exact: true })
      .click();
    await editRuleModal.save();

    // The rule list shows the person by name, not by id
    const rule = rulesPage.getNthRule(0);
    await expect(rule.conditions).toHaveText([/has people Jane Smith$/]);
    await expect(rule.actions).toHaveText(['set category to General']);

    const accountPage = await navigation.goToAccountPage('HSBC');
    await accountPage.createSingleTransaction({
      payee: 'Zeta Market',
      notes: 'lunch with @jane-smith',
      debit: '12.34',
    });
    await accountPage.createSingleTransaction({
      payee: 'Zeta Costco',
      notes: 'gas for @joe-smith',
      debit: '23.45',
    });

    const rows = accountPage.transactionTableRow;
    await expect(
      rows.filter({ hasText: 'Zeta Market' }).getByTestId('category'),
    ).toHaveText('General');
    await expect(
      rows.filter({ hasText: 'Zeta Costco' }).getByTestId('category'),
    ).not.toHaveText('General');
  });
});
