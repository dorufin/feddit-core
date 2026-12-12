---
title: Feeds and communities
description: How the feeds are built, how to sort them, and how to find, join and leave communities.
sidebar:
  order: 1
---

A feddit-core site is made of communities. Each community has its own posts, rules and moderators. The feeds gather posts from many communities into one list.

## The feeds

The sidebar lists five feeds.

| Feed       | What it shows                                                                                                                |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Subscribed | Posts from the communities you joined, on this server and on others. This is your front page when you are signed in.         |
| Local      | Posts from the communities that live on this server. This is the front page for visitors who are not signed in.              |
| All        | Every post this server holds: posts from its own communities, and from communities on other servers that people here follow. |
| Popular    | All, without the posts that score under 2.                                                                                   |
| Moderating | Posts from the communities you moderate. You need to be signed in to see it.                                                 |

A post's score is its upvotes minus its downvotes.

If your Subscribed feed is empty, join a few communities. A community on another server starts to fill it once that server accepts your request to join.

### Home

:::note
This arrives in the next release of feddit-core.
:::

**Home** replaces All and Popular. It shows what All shows, every post this server holds, sorted by Hot unless you pick another sort. Home is the front page at `/` for everyone, signed in or not. Subscribed moves to `/subscribed` and is for signed-in members. Popular and its score filter are gone, and the old `/all` and `/popular` addresses lead to Home. The sidebar lists Home, Subscribed, Local, Moderating and Saved.

## Sort a feed

Open the **Sort** menu above the posts and pick one:

- **Hot** weighs a post's score against its age, so recent posts with votes rise and older ones sink. Posts from the past week come before older ones. Hot is the default.
- **New** shows the newest posts first.
- **Old** shows the oldest posts first.
- **Top** shows the highest score first, within a period: 1 hour, 6 hours, 12 hours, Day, Week, Month, Year or All time. Top starts at Day.

The sort is part of the page address, so you can bookmark or share a sorted feed.

## Change the view

Open the **View** menu and pick **Card**, **Classic** or **Compact**. Classic is the default. Your choice is saved in this browser.

## Load more posts

More posts load as you scroll down. If they do not, use **Next page** at the end of the list. When there are no more, the feed says "That is everything for now."

## Pinned posts

:::note
This arrives in the next release of feddit-core.
:::

Site admins can pin posts to the top of Home, and a community's moderators can pin posts to the top of its page. Up to 5 pinned posts lead the first page under every sort, marked **[pinned]**, and are not repeated further down. A pin to Home also leads Local when the post's community is on this server. See [Pin a post](/moderating/community-tools/#pin-a-post).

## Follow in a feed reader

:::note
This arrives in the next release of feddit-core.
:::

Home, Local, each community and each person have an Atom feed, so you can follow them in a feed reader without an account. Most readers find the feed when you give them the page's address. If yours does not, give it the feed's address:

| Feed        | Address               |
| ----------- | --------------------- |
| Home        | `/feed.atom`          |
| Local       | `/local/feed.atom`    |
| A community | `/c/<name>/feed.atom` |
| A person    | `/u/<name>/feed.atom` |

Put your site's address in front, such as `https://example.social/c/gardening/feed.atom`. A community or person on another server uses the same name as their page here, such as `/c/gardening@other.example/feed.atom`.

What a feed holds:

- The 30 newest posts, newest first, with their text and pictures. A very long post comes as its opening lines and a **Read the whole post** link. A person's feed holds their posts, not their comments.
- What a visitor who is not signed in would see, whoever reads it. Posts marked NSFW or NSFL are left out, and pinned posts are not moved to the top.
- Changes can reach your reader up to about 5 minutes late.

A community marked NSFW, a removed community and a deleted account have no feed.

## Recent posts

:::note
This arrives in the next release of feddit-core.
:::

Beside the feed, **Recent posts** lists the last posts you opened in this browser, up to 10. Use **Show more** and **Show fewer** to see all of them, and **Clear** to empty the list.

The list is kept in this browser only. Signing out clears it. A post you can no longer see drops out of it.

## Find a community

Press **Browse all communities** in the sidebar to open the directory, **Communities**. On a phone, it is the **Communities** tab.

- **Scope**: **Local** lists the communities on this server. **All** adds the communities from other servers that this server knows about.
- **Sort**: **Most subscribers**, **Most active**, **Newest** or **A to Z**.
- **NSFW**: **Hide NSFW**, **Show NSFW** or **Only NSFW**. NSFW communities are listed only if you declared that you are 16 or older and chose to show them.
- **View**: **List** or **Cards**.

Type in **Search communities** to filter by name.

The counts are this server's own. **Subscribers** are the people on this server who joined. **Active this week** counts the people who posted in the last 7 days, among the posts this server holds. Neither is the community's total on its home server.

A community on another server shows up in the directory once someone here has found it by its address. To find one yourself, see [Communities and people on other servers](/using/other-servers/).

## Join a community

Press **Join** on the community's page or on its row in the directory.

- A community on this server: you join at once.
- A community on another server: the button shows **Pending** until that server accepts your request. Your inbox tells you when it does. Press **Pending** to cancel the request.

To leave a community, press **Joined**.

You cannot join a community that has banned you.

## Pin your favourite communities

In the directory, each community you joined, or asked to join, has a **Pin** button: "Pin to the top of your communities". Pinned communities come first in the sidebar.

Your pinned communities are listed above the directory. Use **Move up** and **Move down** to change their order, and **Unpin** to remove one. You need to join a community before you can pin it.

## A community's page

A community's page has two parts: **Posts** and **About**. About holds:

- the description;
- the **Rules**, numbered;
- the **Moderators**;
- the **Languages** of its posts;
- a link to the **Modlog for this community**.

If posting is restricted, the page says "Only moderators can post here". Everyone can still read and comment.

## NSFW communities and posts

A community or post marked NSFW holds nudity or other adult content. NSFL marks graphic content, and always counts as NSFW too.

- Signed out, NSFW content stays hidden.
- Signed in, you see it after a one-time declaration that you are 16 or older. Enter your date of birth and press **Declare and continue**. The site keeps that you declared it, and when. Your date of birth is never stored.
- If you chose **Hide NSFW**, an NSFW page offers **Show once**, which shows NSFW content in that community until you close the browser, and **Show always**, which turns Hide NSFW off in this browser. The **Hide NSFW** button on an NSFW page turns it back on.

In a feed, a sensitive post's picture is covered. Press **Show** to see it.

## Create your own community

See [Creating a community](/using/creating-a-community/).
