---
title: Custom code
description: Add your own HTML to the head and the end of every page, and your own CSS, from the Custom code tab.
sidebar:
  order: 6
---

:::note
This arrives in the next release of feddit-core.
:::

The **Custom code** tab (`/admin/custom-code`) lets you add your own code to the site's pages: an analytics or chat snippet your provider gives you, extra `<meta>` or `<link>` tags, or CSS that changes how the site looks. Like every admin page, it needs a session signed in with two-factor. See [Admin access](/administering/admin-access/).

## What added code can do

The tab opens with a warning: **Custom code can do anything a page can**.

Take it literally. A script in the header or footer runs in every visitor's browser, with the same power as the site's own code. It can read and change anything on the page, including what members type into it, and it can send what it reads anywhere. A script you load from another site runs whatever that site serves, today and after it changes. Nothing you add is checked, cleaned or blocked.

Add only code you trust, from providers you trust. Before you add a snippet, know who wrote it and what it loads. Remove code you no longer use.

## The three fields

| Field      | Where it goes                                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------------------------------- |
| **Header** | HTML placed at the end of `<head>`, as your provider gives it: scripts, `<meta>`, `<link>`, `<noscript>`.        |
| **Footer** | HTML placed just before `</body>`, after the site's own scripts.                                                 |
| **CSS**    | Plain CSS, without a `<style>` tag. It is loaded after the site's own styles, so your rules can override theirs. |

Each field holds up to 256 KB and has its own form:

1. Paste or write the code.
2. Check the size under the field, such as "2.4 KB of 256 KB".
3. Press **Save**.

"Saved." means the field was stored, and pages load it from the next page view. Code larger than 256 KB is refused with "This is larger than 256 KB. Nothing was saved." To remove code, empty the field and press **Save**.

Under each field, "Last changed by" names the admin who saved it last, with the date and time in UTC, and links to the modlog.

## Which pages get it

Every page of the site gets the code, except these:

- every admin page;
- everything under `/auth`: signing in and signing up, password reset, emailed codes and links, two-factor, and Google sign-in;
- everything under `/invite`;
- `/settings/security`, `/settings/account` and the API token pages.

These pages hold passwords, codes, tokens and the controls that change your admin access, so added code never runs on them. If custom code breaks the site, you can still sign in and fix it here.

Custom code is never added to anything that is not a page: the API, [Atom feeds](/using/feeds-and-communities/#follow-in-a-feed-reader), images and federation.

While a header or footer is set, going from a page with custom code to one without it, or back, loads the whole page again instead of only its content. That keeps scripts from carrying over onto the pages above. CSS never carries over either.

## The modlog

Each save is written to the modlog as "Changed the custom header", "Changed the custom footer" or "Changed the custom CSS", with the admin who saved it. Anyone who reads the modlog sees that the code changed. Only admins see the code before and after. See [The modlog for admins](/administering/modlog/).

## Turn it off on the server

If custom code breaks the site in a way you cannot fix from this tab, the server operator can set `FEDDIT_CORE_CUSTOM_CODE=off` on web and restart it. No page gets the custom code then, and what is saved stays. The tab says "Custom code is turned off on the server (FEDDIT_CORE_CUSTOM_CODE=off), so no page gets it. You can still edit and save it here." See [Configuration reference](/self-hosting/configuration/#atom-feeds-and-custom-code).

Custom code is not part of the public API.
