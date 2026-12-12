---
title: Creating a community
description: Who can create a community, what it needs, and the choices on the New community form.
sidebar:
  order: 2
---

You can start a community on the site when the site allows members to. Site admins can always create one.

:::note
This arrives in the next release of feddit-core.
:::

## What you need

When member communities are switched on in the site settings, the directory shows **New community**. To use it you need:

- an account on this server, with a verified email address;
- two-factor sign-in turned on, and this session signed in with it (see [Two-factor sign-in](/using/profile-and-settings/#two-factor-sign-in));
- not to be banned from the site.

There are limits too:

- You can have at most 3 communities you created that are still live.
- You can create at most 2 communities a day. A deleted community still counts towards the daily limit.
- Each press of **Create community** counts as a try, whether it works or not. After 10 tries in an hour, wait before trying again.

If something is missing, the form page tells you what it is.

## Create the community

1. Open the directory with **Browse all communities**, then press **New community**.
2. Fill in the sections of the form, described below.
3. Press **Create community**.

You become the community's owner.

## The form

### Basics

- **Name**: letters, numbers and underscores, up to 50. The name becomes part of the community's address, `!name@host`, and cannot be changed later. It cannot match any person or community already on this server, in upper or lower case, and some names are reserved.
- **Title**: shown above the community, up to 100 characters. Leave it empty to use the name.
- **Description**: Markdown, up to 10,000 characters. It is shown in the sidebar.

### Rules

Press **Add rule** to add one. Each rule is a line of up to 200 characters. A community can have up to 15 rules. They are shown numbered, the arrows move a rule up or down, and the cross removes it.

### Icon and banner

A community's icon and banner cannot be set yet: their buttons are switched off.

### Content and posting

- **NSFW**: the community is hidden from people who are signed out, have not declared that they are 16 or older, or have Hide NSFW on. Every post in it is marked sensitive.
- **NSFL**: graphic content. It always counts as NSFW too.
- **Posting restricted to moderators**: only moderators can post. Everyone can still read and comment.
- **Languages**: the languages the community's posts are in.

### Visibility

- **Discoverable**: listed in the directory and in search on this server.
- **Indexable**: search engines may index the community and its posts.

## After you create it

The owner, the moderators and site admins can change these settings later with **Edit community**. The name stays as it is. See [Community tools](/moderating/community-tools/).
