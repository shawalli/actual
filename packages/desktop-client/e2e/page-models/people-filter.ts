// fork: people-tags (fork-only file)
import type { Locator, Page } from '@playwright/test';

import type { AccountPage } from './account-page';

/**
 * Drives the `has people` / `has families` filter ops on the Note field.
 * Kept apart from AccountPage so the upstream page model stays untouched.
 */
export class PeopleFilter {
  readonly page: Page;
  readonly accountPage: AccountPage;
  tooltip!: Locator;

  constructor(page: Page, accountPage: AccountPage) {
    this.page = page;
    this.accountPage = accountPage;
  }

  /** Opens the Note filter and switches it to the given op. */
  async open(op: 'has people' | 'has families') {
    const tooltip = await this.accountPage.filterBy('Note');
    await tooltip.selectOp(op);
    this.tooltip = tooltip.locator;
    return tooltip;
  }

  /** Types `query` in the value editor and returns the suggestion buttons. */
  async type(query: string) {
    await this.tooltip.getByRole('textbox').last().fill(query);
  }

  /** A suggestion in the value editor, not a chip in the table behind it. */
  suggestion(name: string | RegExp) {
    return this.page
      .getByRole('button', { name })
      .and(this.page.locator(':not([data-testid="transaction-table"] *)'));
  }

  /** The suggestion list stays open after a pick and covers Apply. */
  async closeList() {
    await this.tooltip.click({ position: { x: 4, y: 4 } });
  }

  /** Applies the filter being edited. */
  async submit() {
    await this.closeList();
    await this.tooltip.getByRole('button', { name: 'Apply' }).click();
  }

  /** Picks each handle in turn, then applies the filter. */
  async apply(op: 'has people' | 'has families', picks: string[]) {
    await this.open(op);
    for (const pick of picks) {
      await this.type(pick);
      await this.suggestion(`@${pick}`).first().click();
    }
    await this.submit();
  }
}
