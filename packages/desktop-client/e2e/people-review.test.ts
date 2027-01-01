// fork: people (fork-only file)
//
// Reviewing the legacy handles that "Discover new people" finds in notes: each
// one is resolved as a person or converted to a family, one at a time.
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import type { AccountPage } from './page-models/account-page';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';
import { PeopleFilter } from './page-models/people-filter';
import type { PeoplePage } from './page-models/people-page';

test.describe('Reviewing legacy people', () => {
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
  });

  test.afterEach(async () => {
    await page?.close();
  });

  /** One transaction per handle, then discovers them and opens the review. */
  async function discover(handles: string[]) {
    accountPage = await navigation.goToAccountPage('Ally Savings');
    for (const handle of handles) {
      await accountPage.createSingleTransaction({
        payee: `Pay ${handle}`,
        notes: `dinner with @${handle} ok`,
      });
    }

    peoplePage = await navigation.goToPeoplePage();
    await peoplePage.discoverPeople();
    await expect(peoplePage.reviewTab).toHaveText(`Review (${handles.length})`);
    await peoplePage.openReview();
  }

  const saveAsPerson = () =>
    page.getByRole('button', { name: 'Save as a person' });
  const saveAsFamily = () =>
    page.getByRole('button', { name: 'Save as a family' });

  test('resolves a legacy handle as a person', async () => {
    await discover(['dave-jones', 'joejanesmith']);
    await peoplePage.reviewHandle('dave-jones');

    await page.getByLabel('First name', { exact: true }).fill('Dave');
    await page.getByLabel('Last name', { exact: true }).fill('Jones');
    await saveAsPerson().click();

    await expect(peoplePage.reviewTab).toHaveText('Review (1)');
    await expect(peoplePage.reviewedHandle).toHaveText('@joejanesmith');

    // The handle is kept and the row is now a normal person
    await peoplePage.peopleTab.click();
    await expect(peoplePage.handleCell('Dave')).toHaveText('@dave-jones');

    // The note still renders as a chip, and the person can be filtered on
    accountPage = await navigation.goToAccountPage('Ally Savings');
    const notes = accountPage.transactionTableRow
      .filter({ hasText: 'Pay dave-jones' })
      .getByTestId('notes');
    await expect(
      notes.getByRole('button', { name: '@dave-jones', exact: true }),
    ).toBeVisible();

    await new PeopleFilter(page, accountPage).apply('has people', [
      'dave-jones',
    ]);
    await expect(
      accountPage.transactionTableRow.filter({ hasText: 'Pay dave-jones' }),
    ).toHaveCount(1);
    await expect(
      accountPage.transactionTableRow.filter({ hasText: 'Pay joejanesmith' }),
    ).toHaveCount(0);
  });

  test('converts a couple handle into a family with an existing and a new member', async () => {
    await discover(['joejanesmith', 'ann-lee']);
    await peoplePage.reviewHandle('joejanesmith');

    await page.getByRole('button', { name: 'A family' }).click();
    await page.getByLabel('Family name').fill('Smith');

    // Keep the handle that is in the notes (the default)
    await expect(
      page.getByRole('radio', { name: 'Keep @joejanesmith' }),
    ).toBeChecked();

    await page.getByLabel('Choose existing people').fill('jane');
    await page
      .getByRole('button', { name: '@jane-smith', exact: true })
      .click();

    await page.getByRole('button', { name: 'Add a new person' }).click();
    await page.getByLabel('First name', { exact: true }).fill('Joe');
    await page.getByLabel('Last name', { exact: true }).fill('Smith');

    await saveAsFamily().click();

    await expect(peoplePage.reviewTab).toHaveText('Review (1)');
    // Reaching @joejanesmith skipped @ann-lee, which is the only handle left,
    // so the card offers to review it again rather than showing it
    await expect(page.getByText('You skipped 1 handles.')).toBeVisible();
    await page.getByRole('button', { name: 'Review them again' }).click();
    await expect(peoplePage.reviewedHandle).toHaveText('@ann-lee');

    // The family keeps the legacy handle and lists both members
    await peoplePage.familiesTab.click();
    const family = peoplePage.row('@joejanesmith');
    await expect(family).toHaveCount(1);
    await expect(family).toContainText('Jane Smith');
    await expect(family).toContainText('Joe Smith');

    // The new member is a person of their own
    await peoplePage.peopleTab.click();
    await expect(peoplePage.handleCell('Joe')).toHaveText('@joe-smith');

    // The handle in the notes now renders as a family chip
    accountPage = await navigation.goToAccountPage('Ally Savings');
    const chip = accountPage.transactionTableRow
      .filter({ hasText: 'Pay joejanesmith' })
      .getByTestId('notes')
      .getByRole('button', { name: /@joejanesmith/ });
    await expect(chip).toBeVisible();
    await expect(chip.getByLabel('Family')).toBeVisible();
  });

  test('reviews several handles one at a time until none are left', async () => {
    await discover(['ann-lee', 'bob-ray', 'cy-fox']);

    for (const left of [3, 2, 1]) {
      await expect(peoplePage.reviewTab).toHaveText(`Review (${left})`);
      await expect(page.getByText(`${left} left`)).toBeVisible();
      await saveAsPerson().click();
      if (left > 1) {
        await expect(peoplePage.reviewTab).toHaveText(`Review (${left - 1})`);
      }
    }

    // The tab goes away and the page falls back to the people list
    await expect(peoplePage.reviewTab).toHaveCount(0);
    for (const handle of ['@ann-lee', '@bob-ray', '@cy-fox']) {
      await expect(peoplePage.handleCell(handle)).toHaveText(handle);
    }
  });

  test('skipping moves on without resolving, and skipped handles can be reviewed again', async () => {
    await discover(['ann-lee', 'bob-ray']);

    const first = await peoplePage.reviewedHandle.textContent();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(peoplePage.reviewedHandle).not.toHaveText(first ?? '');
    await expect(peoplePage.reviewTab).toHaveText('Review (2)');

    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(page.getByText('You skipped 2 handles.')).toBeVisible();

    await page.getByRole('button', { name: 'Review them again' }).click();
    await expect(peoplePage.reviewedHandle).toHaveText(first ?? '');
  });

  test('the last handle left cannot be skipped', async () => {
    await discover(['ann-lee', 'bob-ray']);
    await expect(
      page.getByRole('button', { name: 'Skip for now' }),
    ).toBeVisible();

    await saveAsPerson().click();
    await expect(peoplePage.reviewTab).toHaveText('Review (1)');
    await expect(page.getByText('1 left')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Skip for now' }),
    ).toHaveCount(0);
  });

  test('switching between a person and a family does not resolve anything', async () => {
    await discover(['ann-lee']);

    await page.getByRole('button', { name: 'A family' }).click();
    await expect(page.getByLabel('Family name')).toBeVisible();
    await page.getByRole('button', { name: 'A person' }).click();
    await expect(saveAsPerson()).toBeVisible();

    await expect(peoplePage.reviewTab).toHaveText('Review (1)');
  });

  test('the family form validates the handle and new members', async () => {
    await discover(['joejanesmith']);
    await page.getByRole('button', { name: 'A family' }).click();

    // A family needs a name
    await page.getByLabel('Family name').fill('Smith');
    await expect(saveAsFamily()).toBeEnabled();
    await page.getByLabel('Family name').fill('');
    await expect(saveAsFamily()).toBeDisabled();
    await page.getByLabel('Family name').fill('Smith');

    // A typed handle must be valid
    const invalid = page.getByText(
      'Handles can use letters, numbers, hyphens and periods.',
    );
    await page.getByLabel('Custom handle').fill('not valid!');
    await expect(invalid).toBeVisible();
    await expect(saveAsFamily()).toBeDisabled();
    await page.getByLabel('Custom handle').fill('the-smiths');
    await expect(invalid).toBeHidden();
    await expect(saveAsFamily()).toBeEnabled();

    // A new member needs a name, and a handle nobody else has
    await page.getByRole('button', { name: 'Add a new person' }).click();
    await expect(saveAsFamily()).toBeDisabled();

    await page.getByLabel('First name', { exact: true }).fill('Jane');
    await page.getByLabel('Last name', { exact: true }).fill('Smith');
    await expect(page.getByText('@jane-smith is already taken.')).toBeVisible();
    await expect(saveAsFamily()).toBeDisabled();

    await page.getByLabel('Handle (optional)').fill('jane-s');
    await expect(page.getByText(/is already taken/)).toHaveCount(0);
    await expect(saveAsFamily()).toBeEnabled();

    // Removing the new member also clears the way
    await page.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByLabel('Handle (optional)')).toHaveCount(0);
    await expect(saveAsFamily()).toBeEnabled();
  });
});
