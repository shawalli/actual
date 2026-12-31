<p align="center">
  <img src="/demo.png" alt="Actualbudget" />
</p>

🚨🚨🚨 **READ THIS FIRST** 🚨🚨🚨

## This Project

### Why did you fork actualbudget/actual?

This project is a soft fork of actualbudget/actual ("the root project"). It contains all of the features and functionality of the root project, as well as additional contributions of mine that were not approved for the root project. Right now, the main feature this repo has is transaction flags.

### ⭐️ Unique Features ⭐️

- **Resizable Columns** - The [long-sought-after feature](https://github.com/actualbudget/actual/issues/536) is implemented in this fork for All-Accounts and Account-specific views! Some columns remain static, such as the cleared column and the flags column. But most other columns are resizeable on desktop. Your preferences persist in local storage, so the next time you load up Actual your column width changes are still there. To clear columns back to their defaults, use the reset button in Settings.

- **Transaction Flags** - Short-lived flags that can further organize and isolate transactions. Useful for things like balancing a budget, finding a missing transaction, managing submissions for reimbursements to your company, healthcare savings account, etc. Transaction flags are a first class transaction fields, with support for:
  - [x] recently-used flags
  - [x] bulk-editing
  - [x] filtering
  - [x] split-transactions
  - [x] full mobile support
  - [ ] rules/schedules (coming soon)

- **Gift-Card Split Transactions** - Special split-transaction type that simplifies the process of using gift cards. When selected, creates a split transaction where the first split contains the gift card, categorized as Income. Every time a split transaction is added with a payment/deposit, the gift-card split transaction updates its payment/deposit to offset the new difference. This process works both for spending from a gift card and returning money to a gift card (e.g. returning an item bought with a gift card.) The gift-card logic enables gift cards to be treated like just-in-time income, so that users do not need to manage long-lived accounts for gift cards. Supported on mobile as well.

- **People** - Mention people in transaction notes using `@handle`. Useful for things like splitting a bill, tracking gift purchases, etc. When combined with tags, provides another lens through which to view and organize transactions. People can be grouped into families, and family handles can also be used in transactions. People and families are managed with a separate People page.

- **Series Split Reports** - In addition to the split option in custom reports, you can organize by data series. Practically, this allows you group across two axes, much like a pivot table. This report type is useful for organizing spending by person/family, by tags or categories.

### Versioning

This project attempts to be everything in the root project and then additional features. In terms of versioning, I adhere to the versions published in the root project. That is to say, if the root project releases 2.12.0, this project will merge all commits from its `master` branch into `fork/master` and tag this project with 2.12.0.0. If any changes are made in this project, the fourth number increments, e.g. 2.12.0.1. This follows for patch, minor, and major versions.

As this fork is borne out of wanting a particular featureset, and not to disrupt or usurp the root project, I will "sync" it with the root project sporadically as needed. At this time, I do not intend to match every single release in the root project.

---

## Getting Started

Actual is a local-first personal finance tool. It is 100% free and open-source, written in NodeJS, it has a synchronization element so that all your changes can move between devices without any heavy lifting.

If you are interested in contributing, or want to know how development works, see our [contributing](https://actualbudget.org/docs/contributing/) document we would love to have you.

Want to say thanks? Click the ⭐ at the top of the page.

## Key Links

- Actual [discord](https://discord.gg/pRYNYr4W5A) community.
- Actual [Community Documentation](https://actualbudget.org/docs)
- [Frequently asked questions](https://actualbudget.org/docs/faq)

## Installation

There are four ways to deploy Actual:

1. One-click deployment [via PikaPods](https://www.pikapods.com/pods?run=actual) (~2.00 $/month) - recommended for non-technical users
1. Managed hosting [via Fly.io](https://actualbudget.org/docs/install/fly) (~1.50 $/month)
1. Self-hosted by using [a Docker image](https://actualbudget.org/docs/install/docker)
1. Local-only apps - [downloadable Windows, Mac and Linux apps](https://actualbudget.org/download/) you can run on your device

Learn more in the [installation instructions docs](https://actualbudget.org/docs/install/).

## Ready to Start Budgeting?

Read about [Envelope budgeting](https://actualbudget.org/docs/getting-started/envelope-budgeting) to know more about the idea behind Actual Budget.

### Are you new to budgeting or want to start fresh?

Check out the community's [Starting Fresh](https://actualbudget.org/docs/getting-started/starting-fresh) guide so you can quickly get up and running!

### Are you migrating from other budgeting apps?

Check out the community's [Migration](https://actualbudget.org/docs/migration/) guide to start jumping on the Actual Budget train!

## Documentation

We have a wide range of documentation on how to use Actual, this is all available in our [Community Documentation](https://actualbudget.org/docs), this includes topics on Budgeting, Account Management, Tips & Tricks and some documentation for developers.

## Contributing

Actual is a community driven product. Learn more about [contributing to Actual](https://actualbudget.org/docs/contributing/).

### Code structure

The Actual app is split up into a few packages:

- loot-core - The core application that runs on any platform
- desktop-client - The desktop UI
- desktop-electron - The desktop app

More information on the project structure is available in our [community documentation](https://actualbudget.org/docs/contributing/project-details).

### Feature Requests

Current feature requests can be seen [here](https://github.com/actualbudget/actual/issues?q=is%3Aissue+label%3A%22needs+votes%22+sort%3Areactions-%2B1-desc).
Vote for your favorite requests by reacting :+1: to the top comment of the request.

To add new feature requests, open a new Issue of the "Feature Request" type.

### Translation

Make Actual Budget accessible to more people by helping with the [Internationalization](https://actualbudget.org/docs/contributing/i18n/) of Actual. We are using a crowd sourcing tool to manage the translations, see our [Weblate Project](https://hosted.weblate.org/projects/actualbudget/). Weblate proudly supports open-source software projects through their [Libre plan](https://weblate.org/en/hosting/#libre).

<a href="https://hosted.weblate.org/engage/actualbudget/">
<img src="https://hosted.weblate.org/widget/actualbudget/actual/287x66-grey.png" alt="Translation status" />
</a>

## Sponsors

Thanks to our wonderful sponsors who make Actual Budget possible!

<a href="https://www.netlify.com"><img src="https://www.netlify.com/v3/img/components/netlify-color-accent.svg" alt="Deploys by Netlify" /></a>
<a href="https://depot.dev"><img src="https://depot.dev/badges/built-with-depot.svg" alt="Built with Depot" /></a>
<a href="https://www.docker.com"><img src="https://www.docker.com/app/uploads/2023/05/symbol_blue-docker-logo.png" alt="Docker" height="48" /></a>
<a href="https://github.com"><img src="https://avatars.githubusercontent.com/u/9919?s=200&v=4" alt="GitHub" height="48" /></a>
<a href="https://www.anthropic.com"><img src="https://avatars.githubusercontent.com/u/76263028?s=200&v=4" alt="Anthropic" height="48" /></a>
