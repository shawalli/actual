// fork: people (fork-only file)
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

export type PersonEntry = {
  first?: string;
  last?: string;
  /** Overrides the generated handle. Without the leading `@`. */
  handle?: string;
  description?: string;
};

export type FamilyEntry = {
  name: string;
  handle?: string;
  description?: string;
  /** Member names as the picker lists them, e.g. `@jane-smith`. */
  members?: string[];
};

export class PeoplePage {
  readonly page: Page;
  readonly searchBox: Locator;
  readonly table: Locator;
  readonly rows: Locator;
  readonly addPersonButton: Locator;
  readonly addFamilyButton: Locator;
  readonly peopleTab: Locator;
  readonly familiesTab: Locator;
  readonly reviewTab: Locator;
  readonly form: Locator;

  constructor(page: Page) {
    this.page = page;

    this.searchBox = page.getByPlaceholder(/^Filter (people|families)…$/);
    this.table = page.getByTestId('table');
    this.rows = this.table.getByTestId('row');
    this.addPersonButton = page.getByRole('button', { name: 'Add new person' });
    this.addFamilyButton = page.getByRole('button', { name: 'Add new family' });
    this.peopleTab = page.getByRole('button', { name: 'People', exact: true });
    this.familiesTab = page.getByRole('button', {
      name: 'Families',
      exact: true,
    });
    this.reviewTab = page.getByRole('button', { name: /^Review \(\d+\)$/ });
    this.form = page
      .getByTestId('new-person')
      .or(page.getByTestId('new-family'));
  }

  async waitFor() {
    await this.peopleTab.waitFor();
  }

  async searchFor(text: string) {
    await this.searchBox.fill(text);
  }

  /** The row whose cells contain `text` (a name or `@handle`). */
  row(text: string | RegExp) {
    return this.rows.filter({ hasText: text });
  }

  handleCell(text: string | RegExp) {
    return this.row(text).getByTestId('handle');
  }

  async openPersonForm() {
    await this.peopleTab.click();
    await this.addPersonButton.click();
    await this.form.waitFor();
  }

  async openFamilyForm() {
    await this.familiesTab.click();
    await this.addFamilyButton.click();
    await this.form.waitFor();
  }

  async closeForm() {
    await this.form.getByTestId('close-button').click();
    await this.form.waitFor({ state: 'hidden' });
  }

  /** Adds a person through the creation form and closes the form. */
  async addPerson({ first, last, handle, description }: PersonEntry) {
    await this.openPersonForm();
    if (first) await this.form.getByLabel('First name').fill(first);
    if (last) await this.form.getByLabel('Last name').fill(last);
    if (handle) {
      await this.form.getByLabel('Handle', { exact: true }).fill(handle);
    }
    if (description) {
      await this.form.getByLabel('Description').fill(description);
    }
    await this.form.getByTestId('add-button').click();
    await this.closeForm();
  }

  /** Adds a family through the creation form and closes the form. */
  async addFamily({ name, handle, description, members = [] }: FamilyEntry) {
    await this.openFamilyForm();
    await this.form.getByLabel('Family name').fill(name);
    if (handle) {
      await this.form.getByLabel('Handle', { exact: true }).fill(handle);
    }
    if (description) {
      await this.form.getByLabel('Description').fill(description);
    }
    for (const member of members) {
      const input = this.form.getByPlaceholder('Choose members');
      await input.fill(member);
      await this.page
        .getByRole('button', { name: member, exact: true })
        .click();
    }
    await this.form.getByTestId('add-button').click();
    await this.closeForm();
  }

  /** Selects a row's checkbox, then runs an action from the "N People" menu. */
  async runSelectionAction(text: string | RegExp, action: string | RegExp) {
    const row = this.row(text);
    // The checkbox only shows on hover
    await row.hover();
    await row.getByTestId('select').click();
    await this.page
      .getByRole('button', { name: /^\d+ (People|Families)$/ })
      .click();
    await this.page.getByRole('button', { name: action }).click();
  }

  /** Types a new handle into a row's handle cell and presses Enter. */
  async setHandle(text: string | RegExp, handle: string) {
    await this.handleCell(text).click();
    const input = this.handleCell(text).getByRole('textbox');
    await input.fill(handle);
    await input.press('Enter');
  }

  /** Confirms the "Update N transactions?" dialog that a rename can raise. */
  async confirmRename(count: number) {
    const dialog = this.page.getByRole('dialog');
    await expect(
      dialog.getByText(`Update ${count} transactions?`),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Update' }).click();
    await dialog.waitFor({ state: 'hidden' });
  }

  async toggleHidden(show: boolean) {
    await this.page.getByRole('button', { name: 'Menu', exact: true }).click();
    await this.page
      .getByRole('button', {
        name: show ? 'Show hidden people' : "Don't show hidden people",
      })
      .click();
  }

  /** The `@handle` in the "Who is @handle ?" heading of the review card. */
  get reviewedHandle() {
    return this.page.getByText(/^@[\w.-]+$/).first();
  }

  /** Opens the Review tab on the first handle waiting for review. */
  async openReview() {
    await this.reviewTab.click();
    await this.reviewedHandle.waitFor();
  }

  /** Skips ahead until the review card shows `@handle`. */
  async reviewHandle(handle: string) {
    const skip = this.page.getByRole('button', { name: 'Skip for now' });
    for (let i = 0; i < 20; i++) {
      const shown = await this.reviewedHandle.textContent();
      if (shown === `@${handle}`) return;
      await skip.click();
      await expect(this.reviewedHandle).not.toHaveText(shown ?? '');
    }
    throw new Error(`@${handle} is not up for review`);
  }

  async discoverPeople() {
    await this.page.getByRole('button', { name: 'Menu', exact: true }).click();
    await this.page
      .getByRole('button', { name: 'Discover new people' })
      .click();
  }
}
