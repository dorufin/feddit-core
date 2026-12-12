---
title: Pages and operator details
description: How to write, publish and unpublish the terms, privacy policy, About and other site pages, and fill in the operator details they use.
sidebar:
  order: 9
---

Your instance serves a fixed set of its own pages, such as the terms of service and the privacy policy. You write them on the **Pages** tab (`/admin/pages`). Each page can be written in English and in German. Visitors see a page only once you publish it.

## The pages

| Page                     | Address              |
| ------------------------ | -------------------- |
| Terms of service         | `/terms`             |
| Privacy policy           | `/privacy`           |
| Community rules          | `/rules`             |
| Moderation and appeals   | `/moderation-policy` |
| Federation policy        | `/federation-policy` |
| Copyright notices (DMCA) | `/dmca`              |
| Report illegal content   | `/illegal-content`   |
| Remove an intimate image | `/take-it-down`      |
| Under-16 accounts        | `/under-16`          |
| About                    | `/about`             |

The set is fixed: you cannot add a page with another address. A page that is not published answers "not found", except **About**: with no About page published, `/about` still shows your **Site name** and **Description** from [Site settings](/administering/site-settings/#identity).

Every published page also lists the other published pages, under **Legal and safety**.

## Languages

A visitor gets the page in their browser's language when it is published in that language, and the English version otherwise. Write the English version of every page you publish. A German version is optional.

## The Pages list

The list has one row per page, with its **URL** and a status for **English** and **German**:

- **Not added**: no draft exists yet.
- **Draft**: written but never published.
- **Published**, with the date and who published it.
- **Unpublished changes**: published, and the draft has been saved again since. Visitors still see the published version.

Each language has an **Edit** link. For a published page, **View** opens it.

## Start from the shipped drafts

feddit-core ships example texts for the legal pages. They are a starting point, not legal advice: read them and rewrite them for your instance.

Press **Add the shipped drafts** to add them as English drafts. Pages that already exist are left untouched, so pressing it again only adds what is missing ("Nothing to add: every shipped draft is already there."). The About page has no shipped draft.

If you offer Google sign-in (next release), your privacy page must say so. See [Sign-in and Google](/administering/sign-in/#update-your-privacy-page).

## Fill in the operator details first

The shipped drafts contain placeholders that are filled when you publish:

| Placeholder          | Filled from                                      |
| -------------------- | ------------------------------------------------ |
| `{{OPERATOR_NAME}}`  | **Name** under Operator in Settings              |
| `{{POSTAL_ADDRESS}}` | **Postal address**, its lines joined with commas |
| `{{JURISDICTION}}`   | **Jurisdiction**                                 |
| `{{CONTACT_EMAIL}}`  | **Contact email**                                |
| `{{EFFECTIVE_DATE}}` | The date you publish, in UTC, as `YYYY-MM-DD`    |

Set the first four in [Site settings](/administering/site-settings/#operator) before you publish. Visitors see these details.

A page with a placeholder that has no value cannot be published. That includes an operator detail you left empty and any other `{{NAME}}` in the text that Settings does not fill: write over those in the draft.

## Edit and publish a page

1. On the Pages list, press **Edit** for the page and language.
2. Write the **Title** (1 to 120 characters) and the text under **Markdown** (up to 50,000 characters).
3. Switch to **Preview** to see the text as visitors will see it.
4. Press **Save draft** to keep your work without publishing it, or **Publish** to put it live.

**Publish** also saves what is in the form. It fills the placeholders and puts that version live. If a placeholder is still missing a value, nothing is published and the page lists the ones to fix ("Not published. These placeholders still need a value:"), with a link to **Open Settings**.

Changing the operator details later does not change pages already published. Publish them again to fill in the new details.

## Unpublish a page

Press **Unpublish** in the editor of a published page. Visitors no longer see it in that language, and the draft is kept, so you can publish it again later.

Publishing and unpublishing are written to the modlog, in an entry only admins see.
