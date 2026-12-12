---
title: Community tools
description: Who moderates a community, and the tools moderators use to remove and restore content, ban people and edit the community.
sidebar:
  order: 1
---

Moderators look after a community: they keep it to its rules and topic. This page covers who they are and what they can do.

## Who moderates a community

A community's **Moderators** are listed on its page, under About. Each one is an **owner** or a **moderator**.

- On this server, the person who creates a community becomes its owner.
- For a community on another server, the list comes from that server. Someone on this server who is listed there can moderate the community here. Beside each name, the list says whether it is up to date. A name marked stale or unknown grants nothing here until the list is confirmed again.
- Site admins can moderate every community. They need two-factor sign-in turned on, and to have signed in with it.

Owners and moderators have the same tools on the website. A moderator who is banned from the site, or from the community, loses their tools until the ban ends.

:::note
This arrives in the next release of feddit-core.
:::

The owner of a community on this server can add or remove its moderators through the API. The website has no page for this yet, and an owner's role cannot be changed.

Moderators can also use these tools from a script or bot, through the API with a token that has the `mod:read` and `mod:write` scopes. See [Moderation and admin](/api/moderation-and-admin/).

## Where the tools are

:::note
This arrives in the next release of feddit-core.
:::

- On a post's page, the **Moderation** panel beside the post holds the tools for that post. On a narrow screen they are in the **Mod tools** menu.
- On a comment, the tools are in its **More actions** menu.
- On a person's profile, the **Moderation** panel holds the community bans.
- On the community's page, the **Moderation** panel links to **Reports**, **Edit community** and the **Modlog**.

The **Moderating** feed shows the posts of every community you moderate. **Moderation queue** in the sidebar opens your [reports queue](/moderating/reports-queue/).

## Remove a post or comment

Removing takes a post or comment down for everyone but the community's moderators and the site admins.

1. Choose **Remove post** or **Remove comment**.
2. Write a **Reason**. It is required, and the author is told it.
3. Leave **Show the reason in the public modlog** on, or turn it off. Off, the entry is left out of the public log. Moderators still see it, and so does the author.
4. Press **Remove**.

What people see:

- The author gets a notice with your reason.
- Everyone else sees a notice in its place: a removed comment shows `[removed by a moderator]`.
- You still see a removed post, with a note that only moderators see it.
- Moderators and site admins see **Removed by moderators** under a thread: the removed comments, with each reason.

## Restore a post or comment

Choose **Restore post** or **Restore comment** on the removed item, add a reason if you want, and press **Restore**. The author is told.

A post or comment that its author deleted cannot be restored by a moderator.

## Ban someone from the community

A banned person can still read the community, but cannot post, comment or vote there.

1. Choose **Ban author** on one of their posts or comments, or **Ban from** the community on their profile. If you moderate several communities, the profile asks which one.
2. Choose a **Length**: **1 day**, **7 days**, **30 days**, **Permanent**, or **Until a date**. For a date, the ban ends at the end of that day, UTC. The default is 7 days.
3. Tick **Also remove their content** to remove their posts and comments in the community too. The form shows how many there are. Each one can be restored on its own later.
4. Write a **Reason**. It is required.
5. Choose whether to **Show the reason in the public modlog**.
6. Press **Ban**.

The person gets a notice with your reason.

You cannot ban yourself, a site admin, or another moderator of the community.

## Lift a ban

:::note
This arrives in the next release of feddit-core.
:::

On the person's profile, choose **Lift ban in** the community, add a reason if you want, and press **Lift ban**. They can post, comment and vote there again, and they are told.

## Edit the community

**Edit community** opens the same form as [creating a community](/using/creating-a-community/#the-form), without the name. Press **Save changes** when you are done.

Each edit is logged in the modlog with your handle and the fields you changed.

You can only edit a community that lives on this server. A community on another server is edited there.

## Pin a post

:::note
This arrives in the next release of feddit-core.
:::

A pinned post leads the list, above the other posts. There are two kinds of pin:

| Pin                  | Who can pin                                                                 | Where the post shows                                             |
| -------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **Pin in community** | The community's moderators and site admins, for a community that lives here | The top of the community's page                                  |
| **Pin to Home**      | Site admins                                                                 | The top of Home, and of Local if its community is on this server |

To pin a post:

1. Open the post's page.
2. In the **Moderation** panel beside the post, or the **Mod tools** menu on a narrow screen, choose **Pin in community** or **Pin to Home**.
3. Press **Pin**.

To take a pin off, choose **Unpin from community** or **Unpin from Home** and press **Unpin**. A pin needs no reason. A removed or deleted post cannot be pinned.

How pinned posts show:

- Up to 5 pinned posts lead the first page, under every sort, newest post first. Later pages leave them out, so each one is listed once. Past 5, the older pins stay where the sort puts them.
- A pinned post carries a **[pinned]** badge where it is pinned: a pin to Home on Home and Local, a pin in a community on that community's page. The post's own page shows **Pinned** for either kind.
- Readers see a pinned post only if they could see it anyway. Subscribed, Moderating, profiles and [Atom feeds](/using/feeds-and-communities/#follow-in-a-feed-reader) do not put pinned posts first.
- A pin in a community is sent to the servers that follow the community, so they show it too. A pin to Home stays on this server.

Only the server a community lives on pins its posts. For a community on another server, its moderators pin there, and the post shows **Pinned** here too.

The modlog lists every pin under **Locks and pins**, in public: "Pinned post" and "Unpinned post" for a community, "Pinned to Home" and "Unpinned from Home" for Home.

## Locked posts

:::note
This arrives in the next release of feddit-core.
:::

On this server, moderators lock and unlock posts through the API only; the website has no button for it. When a community's home server locks one of its posts, the post shows **Locked** here too. Either way, the modlog lists it under **Locks and pins**. A locked post takes no new comments, from anyone, moderators and site admins included.
