// fork: people-reports (fork-only file)
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';

test.describe('Mobile people reports', () => {
  let page: Page;
  let navigation: Navigation;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage({ userAgent: 'playwright' });
    navigation = new Navigation(page);
    const configurationPage = new ConfigurationPage(page);

    await page.goto('/');
    await configurationPage.createTestFile();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  // Like the calendar test in reports.mobile.test.ts, the report is built at
  // desktop width (the editor is desktop-only) and then viewed narrow.
  test('a saved people report is view-only on a narrow viewport', async () => {
    test.setTimeout(120_000);
    const peoplePage = await navigation.goToPeoplePage();
    await peoplePage.addPerson({ first: 'Alice' });
    const accountPage = await navigation.goToAccountPage(
      'Capital One Checking',
    );
    await accountPage.createSingleTransaction({
      debit: '10.00',
      payee: 'Gift Shop',
      notes: 'present @alice',
      category: 'General',
    });

    const reportsPage = await navigation.goToReportsPage();
    await reportsPage.waitToLoad();
    const customReportPage = await reportsPage.goToCustomReportPage();
    const splitRow = page.getByText('Split:', { exact: true }).locator('..');
    await splitRow.getByRole('button').first().click();
    await page.getByRole('button', { name: 'Person', exact: true }).click();
    await customReportPage.selectViz('Data Table');
    await expect(page.getByTestId('report-row-@alice')).toBeVisible();

    await page.getByRole('button', { name: /^Unsaved report/ }).click();
    await page.getByRole('button', { name: 'Save new report' }).click();
    await page
      .getByRole('textbox', { name: 'Report Name' })
      .fill('People report');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(
      page.getByRole('button', { name: /^People report/ }),
    ).toBeVisible();
    const reportUrl = page.url();

    await page.setViewportSize({ width: 350, height: 600 });
    await page.goto(reportUrl);

    await expect(page.getByText('Custom Report: People report')).toBeVisible();
    // No editor: the sidebar and the save menu are not rendered
    await expect(page.getByText('Split:', { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /People scope:/ }),
    ).toHaveCount(0);
    await expect(
      page.getByText('Something went wrong loading this section.'),
    ).toHaveCount(0);
  });
});
