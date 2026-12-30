---
name: upstream-release-sync
description: Sync an upstream Actual Budget release tag into this fork's release branch with one real merge against an explicit merge base, deterministic snapshot/lockfile handling, and sequential gates.
allow_implicit_invocation: true
---

# Upstream Release Sync

Use this skill when syncing an upstream `actualbudget/actual` tag such as `v26.12.0` into this fork.

## Core Rule

Do one real merge of the new upstream tag into a `release/vX.Y.Z` branch created from `fork/master`, then squash-merge the PR into `fork/master`.

Never run a plain `git merge vX.Y.Z`. Fork syncs are squash-merged and upstream release tags live on a squash-style release branch, so git's computed merge base is stale (it can fall back to e.g. `v26.2.0`) and roughly triples the conflicts. Always use the **previously synced upstream tag** (`vPREV`, e.g. `v26.8.1`) as the merge base.

Find `vPREV` from the last `sync: upstream X.Y.Z` commit on `fork/master`, and confirm it with `git merge-base --is-ancestor vPREV vNEW`.

## Branch Setup (worktree recommended)

```bash
git fetch upstream --tags
git worktree add ../actual-vNEW -b release/vNEW fork/master
cd ../actual-vNEW
git config merge.renameLimit 5000

# Optional dry run: list conflicted paths without touching anything
git merge-tree --write-tree --name-only --no-messages --merge-base=vPREV fork/master vNEW
```

## Merge With an Explicit Base

```bash
# 1. Start a merge that records vNEW as the second parent (no content yet)
git merge --no-commit --no-ff -s ours vNEW

# 2. Compute the real merge against vPREV and load it into the working tree
git merge-tree --write-tree --merge-base=vPREV fork/master vNEW > /tmp/mt.txt
git read-tree -u --reset "$(head -1 /tmp/mt.txt)"

# 3. Restore conflict stages so `git status`, `--ours`/`--theirs` work normally
awk 'NR>1 && /^$/{exit} NR>1' /tmp/mt.txt > /tmp/stages.txt
cut -f2 /tmp/stages.txt | sort -u \
  | awk '{print "0 0000000000000000000000000000000000000000\t"$0}' \
  | git update-index --index-info
git update-index --index-info < /tmp/stages.txt

git diff --name-only --diff-filter=U   # remaining conflicts
```

## Deterministic Resolutions (no manual merging)

- e2e snapshots (`packages/desktop-client/e2e/**/*-snapshots/*.png`): `git checkout --theirs` + `git add`.
- `yarn.lock` / `package-lock.json`: take upstream (`git checkout --theirs yarn.lock`), then regenerate with `yarn install` from the repository root once all `package.json` conflicts are resolved. The resulting diff vs upstream should only contain fork-only dependencies.
- Upstream-owned agent docs (`.claude/skills/*`, `.github/agents/*`) where the fork has no fork-specific content: take upstream.
- `AGENTS.md`: take upstream, then re-insert the fork-only sections (Fork Release Workflow, Fork-Only Dependency Metadata).

## Conflict Protocol

1. For each conflict, inspect what the fork changed (`git diff vPREV fork/master -- <path>`) and what upstream changed (`git diff vPREV vNEW -- <path>`).
2. Use upstream as the baseline and re-apply fork features on top, adapted to upstream refactors. Never drop a fork feature or upstream behavior.
3. Escalate (don't guess) when a resolution changes a function signature, DB schema, or test assertion non-additively.
4. Also review fork-touched files that merged cleanly; upstream renames can still break fork code (typecheck/tests catch most of it).
5. Search for conflict markers before validation:

   ```bash
   rg -n "^(<<<<<<<|=======|>>>>>>>)( |$)" . --glob "!.git/**" --glob "!yarn.lock"
   ```

6. Commit the merge before running gates: lage hashes uncommitted files with `git hash-object`, which fails on staged directory symlinks (e.g. `.agents/skills/*`).

## macOS Case-Sensitivity Gotcha

The worktree is created from `fork/master`, so on-disk directory names come from the fork. If upstream renamed a directory's case, the merged index has the new name but the disk keeps the old one, and case-sensitive lint globs in `.oxlintrc.json` stop matching. (v26.12.0 sync: the fork had `component-library/src/Themes/`, upstream uses `themes/`, which triggered ~17 bogus lint errors.) After the merge, compare `git ls-files` paths with `ls` and rename via a temp name (`mv Themes tmp && mv tmp themes`).

## Known Fork-Specific Test Adjustments

- The fork ships no migrations. `additive-migrations.test.ts` and `packages/loot-core/migrations/` stay upstream-verbatim: after the merge, `git diff --stat vNEW HEAD -- packages/loot-core/migrations` must be empty. Fork columns go in `fork-schema.ts` (`FORK_TRANSACTION_COLUMNS`), never in a migration (#25). If upstream adds a `transactions` column with a fork column's name, the merge-guard test in `fork-schema.test.ts` fails: switch `ensureForkSchema` to defer to it.
- Upstream snapshot tests that serialize transactions need the fork columns (`flag`, `isGiftCard`); update with `vitest -u` on the specific file and confirm the diff only adds those keys.

## E2E and VRT (CI doesn't run on the fork)

Upstream workflows use `runs-on: depot-ubuntu-*`, which the fork has no runners for, so PR checks queue forever. Run them locally:

1. Functional e2e on the host: `yarn e2e` (screenshot assertions are no-ops without `VRT=true`). Expected fork adjustments: upstream tests that assume Tab goes Date → Payee must account for the Flag column.
2. VRT in Docker against `HTTPS=true yarn start` on the LAN IP (macOS can't reach localhost from the container):
   `docker run --rm --network host -v "$(pwd)":/work/ -w /work/ mcr.microsoft.com/playwright:v<playwright-version>-jammy /bin/bash -c "E2E_START_URL=https://<LAN_IP>:3001 yarn vrt <file>.test.ts --update-snapshots -g '<titles>'"`
   Put the file name BEFORE `--update-snapshots` (the flag takes an optional value and swallows the next argument). Compare first, then update only fork-affected screenshots (Flag column, gift-card/flag buttons, Reset columns row).
3. On Apple Silicon the container is arm64 while upstream baselines are x86_64. Expect a handful of tiny (<50px) mismatches in screens the fork doesn't touch (v26.12.0: api-keys ×2, bulk-edit date picker) plus focus-timing diffs in the "by date range" / "by amount range" filter VRTs — leave those baselines alone.

## Fork-Only Dependencies

When a dependency is added for a fork-only feature, record it in the owning workspace `package.json` with `forkMetadata.dependencies`.

Example:

```json
"forkMetadata": {
  "dependencies": {
    "@emoji-mart/data": {
      "owner": "fork",
      "reason": "Fork flag emoji picker feature",
      "source": "fork/master",
      "upstreamTag": "v26.7.0"
    }
  }
}
```

Do not add `forkMetadata` entries for dependencies that already come from upstream.

## Sequential Gates

Run gates in this exact order and stop at the first failure:

1. `yarn build`
2. `yarn test`
3. `yarn lint:fix`
4. `yarn typecheck`

If a later fix changes source code after an earlier gate passed, rerun the affected earlier gates before declaring the branch working.

Then open a PR from `release/vNEW` to `fork/master`, squash-merge it, and tag with `./scripts/sync-upstream.sh --finalize` or `./scripts/release-fork.sh sync`.
