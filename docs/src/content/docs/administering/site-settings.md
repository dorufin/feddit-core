---
title: Site settings
description: Every setting on the admin Settings tab, what it does and its default.
sidebar:
  order: 2
---

The **Settings** tab (`/admin/settings`) holds the instance's name, the operator's details, the account cap, the federation settings, the site banner, the page width (until the next release) and the kill switches. You need [admin access](/administering/admin-access/) to open it.

The page has four separate forms, each with its own button:

- the main form (Identity, Operator, Registration, Federation), saved with **Save changes**;
- **Site banner**, saved with **Publish banner**;
- **Layout**, saved with **Save width** (removed in the next release);
- **Kill switches**, one button per switch. See [Kill switches](/administering/kill-switches/).

Every change is written to the modlog, in an entry only admins see.

## Save the main form

1. Change the fields you need.
2. Press **Save changes**.

"Saved." means every field was stored. "Nothing was saved." means at least one value was refused, and the field to fix says "Check this value and try again." Nothing in the form is stored until every field passes. Saving a form where nothing changed writes nothing.

## Identity

| Field           | What it does                                                                                                     | Limit          | Default |
| --------------- | ---------------------------------------------------------------------------------------------------------------- | -------------- | ------- |
| **Site name**   | The brand in the sidebar and in page titles, and the name on the About page. Empty shows your host name instead. | 40 characters  | Empty   |
| **Description** | Plain text shown on the About page and used as the site's meta description.                                      | 500 characters | Empty   |

## Operator

These details fill the placeholders in your site pages when you publish them, and visitors see them. See [Pages and operator details](/administering/legal-pages/).

| Field              | Fills                | Limit                                 | Default |
| ------------------ | -------------------- | ------------------------------------- | ------- |
| **Name**           | `{{OPERATOR_NAME}}`  | 120 characters                        | Empty   |
| **Contact email**  | `{{CONTACT_EMAIL}}`  | A valid email address, or empty       | Empty   |
| **Postal address** | `{{POSTAL_ADDRESS}}` | 300 characters, several lines allowed | Empty   |
| **Jurisdiction**   | `{{JURISDICTION}}`   | 80 characters                         | Empty   |

A postal address on several lines is joined with commas when it is filled into a page.

The **Contact email** is also used in the statement sent to an author when content is removed from the report queue. Without one, the statement tells the author to contact the administrators of the instance.

## Registration

| Field                              | What it does                                                                                                        | Default |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------- |
| **Account cap**                    | The most accounts the instance allows. Sign-up is refused once this many accounts exist. A whole number, 0 or more. | 25      |
| **Members can create communities** | Lets members with two-factor sign-in create communities.                                                            | Off     |

Under **Account cap** the page shows how many accounts are used, such as "12 of 25 accounts used". The count is local accounts that have a login and have not been deleted, your own included. A cap of 0 refuses every sign-up. See [Registration and invites](/administering/registration-and-invites/).

:::note
This arrives in the next release of feddit-core.
:::

With **Members can create communities** on, a member who uses two-factor sign-in can create up to 3 communities that are still live, and at most 2 in any 24 hours. Turning it off stops new ones only: communities that exist stay. Site admins can always create communities.

## Federation

| Field                                      | What it does                                                                                                                                                    | Default |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| **Accept NSFW posts from other instances** | On: posts from other instances that are marked NSFW are accepted. Off: they are rejected on arrival. Posts marked not safe for life (NSFL) are always rejected. | Off     |
| **Trusted for modlog reasons**             | One domain per line. Reasons given by moderators on these instances show in the public modlog. For every other instance it says withheld.                       | Empty   |

Domains are stored in lowercase and each one once. Reasons written on your own instance always show. See [The modlog for admins](/administering/modlog/).

## Site banner

The banner is one short message shown under the header on every page. It is off until you publish one.

1. Turn on **Show the banner**.
2. Write the **Message** (up to 140 characters, plain text: no Markdown or links). Add a **Title** (optional, up to 32 characters, shown in bold before the message) if you like.
3. Optionally add a **Button label** and **Button address**, and a **Link label** and **Link address**. A label is up to 16 characters. An address is a page on this site, starting with `/`, such as `/rules`. Fill in both fields of an action, or leave both empty.
4. Choose how it looks: **Tone** (Neutral, Accent, Success, Warning, Danger or Custom), **Emphasis** (Subtle or Solid), **Alignment** (Centre or Start) and **Icon**.
5. Decide whether people can hide it with **Can be dismissed**.
6. Check the light and dark previews, then press **Publish banner**.

Until you change them, the banner starts as Neutral, Subtle, Centre, with no icon, no title, no actions, and **Can be dismissed** on.

For the **Custom** tone, pick a **Colour** as `#RRGGBB`. Text on it is black or white, whichever reads better, and the color must reach a contrast of 4.5:1 in both themes or it is refused.

When the banner can be dismissed, each browser hides it until you publish the next one. Every publish counts as a new banner, so browsers that dismissed the last one show it again. **Show banner again** brings a banner you dismissed back in your own browser.

To take the banner down, turn off **Show the banner** and press **Publish banner**. The page says "Saved. The banner is off."

## Layout

**Main container width** sets how wide the center column and the right rail are together:

| Choice              | Width                |
| ------------------- | -------------------- |
| **Narrow, 872 px**  | 872 px               |
| **Default, 952 px** | 952 px (the default) |
| **Wide, 1112 px**   | 1112 px              |

Post and comment text keep a readable line length at every width. Phones ignore this setting. Press **Save width** to apply it.

:::note
This arrives in the next release of feddit-core.
:::

The **Layout** section and its **Main container width** setting are removed. Every site has the same frame: the center column and the right rail together are at most 1280 px wide, and on a smaller window the center column narrows first. A site that used **Narrow** or **Default** gets wider. Post and comment text fill the column instead of keeping the shorter line length. A width you chose before is no longer used.

## Kill switches

The last section of the page turns whole features off and on at once. See [Kill switches](/administering/kill-switches/).
