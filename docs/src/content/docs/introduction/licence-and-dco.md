---
title: Licence and DCO
description: Which licences cover the code and how the Developer Certificate of Origin applies to contributions.
sidebar:
  order: 2
---

feddit-core is licensed per package. The `LICENSE` file at the root of the repository says which licence covers which part, and each package carries the full text of its own.

## Which licence covers what

| Part of the repository                                                              | Licence       |
| ----------------------------------------------------------------------------------- | ------------- |
| `packages/core`, `packages/federation`, `packages/web`                              | AGPL-3.0-only |
| `packages/schema`, `packages/ui`                                                    | MIT           |
| Everything else: tooling, CI, deployment files, scripts, tests outside the packages | AGPL-3.0-only |

The server, the federation code and the web app are under the GNU Affero General Public License, version 3 only. Among other things, the AGPL asks anyone who runs a modified version for people over a network to offer those people the modified source. Read the licence text in `packages/core/LICENSE` for the terms themselves.

The shared contracts (`schema`) and the interface components (`ui`) are under the MIT licence, so other projects can reuse them on permissive terms.

Third-party code keeps its own licence. Dependencies are installed from npm, and each one carries its own.

## The Developer Certificate of Origin

Contributions are accepted under the [Developer Certificate of Origin](https://developercertificate.org/) (DCO), version 1.1. Its text is in the `DCO` file at the root of the repository. By signing off a commit you certify that you wrote it, or otherwise have the right to submit it under the project's licences.

You sign off by adding a `Signed-off-by:` line to every commit message. Git adds it for you with `-s`:

```sh
git commit -s -m "Keep the draft when a reply fails to send"
```

The line names the commit's author:

```text
Signed-off-by: Ada Example <ada@example.org>
```

### How it is checked

Every pull request runs a DCO job in CI (`scripts/check-dco.sh`). It reads each commit in the pull request and fails unless the message contains `Signed-off-by:` followed by the author's name and email, as Git records them (letter case is not compared). Merge commits are skipped, and so are commits whose author is a GitHub bot account (an email ending in `[bot]@users.noreply.github.com`), since a bot cannot certify anything.

### Fixing a missing sign-off

If the job fails, add the sign-off and push again:

```sh
# The last commit only
git commit --amend --no-edit -s

# Every commit on your branch since main
git rebase --signoff main
```

Both rewrite your branch's history, so push with `git push --force-with-lease`.
