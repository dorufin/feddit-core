---
title: Security policy
description: How to report a security issue privately.
sidebar:
  order: 7
---

If you find a security issue in feddit-core, please report it privately so it can be fixed before anyone else learns of it.

## How to report

Use GitHub's private vulnerability reporting on the feddit-core repository: open the repository's **Security** tab and choose **Report a vulnerability**. The report goes privately to the project's maintainers.

Please do not open a public issue or pull request about it, and do not discuss it in public, until a fix has landed.

## What to include

- What the issue is and what an attacker could do with it.
- The steps to reproduce it, as small as you can make them.
- The commit or date of the code you tested.
- Any setting that matters, such as `FEDDIT_CORE_TRUSTED_PROXY` or whether uploads are on.

## What is in scope

The feddit-core software itself: the code in the feddit-core repository, including the web and worker processes, federation, the API and the container image it builds.

Not in scope: the content or operation of any particular site that runs feddit-core. That site's own operators handle reports about its members, its posts and how it is run.

## Where fixes land

feddit-core has no numbered releases yet. Fixes land on the main branch, and sites pick them up by building from it again, as [Upgrading](/self-hosting/upgrading/) describes.
