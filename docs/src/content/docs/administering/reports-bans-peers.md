---
title: Reports, bans and peers
description: How admins handle the report queue, ban people from the whole instance, and control other instances.
sidebar:
  order: 5
---

This page covers three admin tabs: **Reports**, **Bans** and **Peers**.

## Reports

The **Reports** tab (`/admin/reports`) is the report queue. Community moderators see the reports for the communities they moderate. As an admin you see every community's reports and the reports that go only to admins. For the moderator's view, see [The reports queue](/moderating/reports-queue/).

### Who sees which report

A report goes to one of two audiences:

- **Moderators and admins**: reports about a post or comment in the categories Threats or harassment, Hate, Spam, Fraud or illegal activity, Sexual content and Something else.
- **Admins only**: reports in the categories Child safety, Terrorism or serious violence, Intimate image, Copyright and Under 16, and every report about a person or a community, whatever its category. These never reach community moderators and are never sent to other instances.

### The tabs

| Tab             | What it lists                                                                    |
| --------------- | -------------------------------------------------------------------------------- |
| **Open**        | Open reports for moderators, in every community.                                 |
| **Escalated**   | Open reports a moderator escalated to the admins.                                |
| **Admins only** | Open reports that went to the admins from the start.                             |
| **Resolved**    | Closed reports that were resolved or removed, with who closed them and the note. |
| **Dismissed**   | Closed reports that were dismissed.                                              |

Narrow the list with **Community** and **Sort** (**Oldest first**, **Newest first** or **Most reports**), then press **Apply**. The rail lists the **Communities with reports**.

### Read a report

Reports about the same item and audience are grouped into one row. The row shows what was reported, how many reports it has, their categories, how long ago the oldest arrived, and who escalated it.

- The reported text is blurred until you press **Show**. The queue never shows images.
- Some text is not shown in the queue at all: content marked sensitive ("Sensitive content is not shown here. Open it to review."), content reported in an admins-only category ("Admins only. Open it to review."), and content that was removed or deleted.
- **Open** goes to the post or comment itself.
- **Reporters and details** lists each report: its number, category, the reporter's handle, "(from another instance)" for a report that came from elsewhere, the date and the reporter's details.

### Act on a report

| Action        | What it does                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| **Resolve**   | Closes every report in the row as resolved. Add an optional **Note** first; it is kept with the reports. |
| **Dismiss**   | Closes every report in the row as dismissed, with the optional **Note**.                                 |
| **Remove**    | For a post or comment: removes it with a statement of reasons and resolves the row. See below.           |
| **Escalate**  | For a moderators' row: moves it to **Escalated**, so it is handled by the admins.                        |
| **Send back** | On the **Escalated** tab: returns the escalated reports to the community's moderators.                   |

Reports that went to the admins from the start cannot be sent back ("Admins only reports cannot go back to moderators.").

If someone else handled the row first, the page says "Someone already handled these reports."

### Remove with a statement of reasons

1. Open **Remove** on the row.
2. Choose the **Community rule** the content broke.
3. Write the **Explanation**, up to 2,000 characters. The author sees it, so do not name the reporters.
4. Press **Remove and resolve**.

The author is notified of the removal. Its reason is a statement of reasons that names the case number, your site name, the rule and your explanation, and tells the author how to ask for a review: by replying to your **Contact email** if you set one in [Site settings](/administering/site-settings/#operator).

A removal from a row on the **Open** tab appears in the public modlog. A removal from an **Escalated** or **Admins only** row is left out of it.

To ban the author as well, open their profile and ban them from there, then press **Resolve** on the row. See [Site bans](#site-bans).

### Reports from other instances

Other instances can send reports to yours:

- about a post or comment in a community hosted on your instance. These land on the **Open** tab, for the community's moderators and you.
- about a person of your instance. These land on **Admins only**.

Other instances send no category, so these reports are filed as **Something else**, with the reason they sent as the details, or "(no reason given)". The reporter's handle is shown, with "(from another instance)". Reports about content in communities hosted elsewhere are not accepted, and reports from other instances are never passed on.

### Reports sent to other instances

Forwarding is the reporter's choice, not yours. When a member reports a post or comment in a community on another instance, or by a person from another instance, the report form can offer "Also send to the moderators of" those instances. It is offered only for categories that are not admins-only, never for reports about a person or a community, and never to a blocked instance. There is no forward action in the queue.

## Site bans

A site ban stops a person from posting, commenting or voting anywhere on your instance. They keep their account and can still read. The **Bans** tab (`/admin/bans`), titled **Banned from this instance**, lists every ban in force.

### Ban someone

1. Under **Ban someone**, enter a handle: `@name` for a person of your instance, or `@name@host` for a person from another instance. Press **Check**.
2. Check the confirmation. It shows how many posts and comments the person has on your instance.
3. Choose the **Length**: **1 day**, **7 days** (the default), **30 days**, **Permanent**, or **Until a date** with the day it **Ends on**.
4. Tick **Also remove their content** to remove their posts and comments in every community. Each item can be restored one by one later.
5. Write the **Reason**. It is required, and the person is told it.
6. Leave **Show the reason in the public modlog** on, or turn it off to leave the entry out of the public log. Moderators and admins still see it.
7. Press **Ban**.

You can also ban from a person's profile: open **Mod tools** and choose **Ban from this instance**.

A person from another instance can be banned only once your server has seen them ("No one is held under @name@host. A person of a peer has to have been seen here first."). Bot accounts can be banned like people. You cannot ban yourself or another admin of this instance.

### How long a ban lasts

A ban with a length ends on its own and leaves the list. **Until a date** ends at the end of that day, UTC. A **Permanent** ban lasts until you lift it.

### What the banned person sees

- A notification that they were banned from this site.
- "You are banned from this instance." when they try to post, comment or vote.
- If they moderate a community, their moderator tools stop working while the ban lasts.

### What other instances see

When you ban someone, your instance sends the ban to the instances it federates with, including whether their content was removed and when the ban ends. The reason is included only when it is shown in the public modlog. Lifting the ban is sent the same way. Blocked instances are sent neither.

Another instance can also ban one of its own people from that instance. Such a ban shows here "by their instance", with its host. When that instance lifts its ban, only its own ban goes: a ban you set stays.

### The list

Each row shows the person, **permanent** or **until** a date, who banned them, when, and the reason ("none given" when there is none).

### Lift a ban

1. Press **Lift** on the row.
2. Optionally write a **Reason** and choose whether it shows in the public modlog.
3. Press **Lift ban**.

## Peers

:::note
This arrives in the next release of feddit-core.
:::

The **Peers** tab (`/admin/peers`) lists every instance your server knows, and lets you decide what your server does about each one. A new instance is treated like any other until you act: its text and images show.

### The list

Each row shows:

- the instance's host;
- its media state: **media shown** (the default), **media quarantined** or **media purged**;
- **inbox paused** and **blocked**, when they apply;
- **dormant**, when deliveries to it have failed for a long time and it has sent nothing. This is information only: you cannot change it;
- the software it runs, or "unknown software";
- how many of its people your server knows;
- when your server last heard from it, or "never heard";
- the reason given for the last change, if any.

Press **Controls** on a row to open that instance's controls below the list.

At the bottom, the page lists the instances **Trusted for modlog reasons**, with a link to change them in [Site settings](/administering/site-settings/#federation).

### The controls

Each control takes effect at once. The optional **Reason** goes with the button you press, and replaces the reason shown before. Left empty, it clears that reason.

| Control                            | What it does                                                                                                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Quarantine media**               | Stops showing the instance's images: your image proxy refuses them and pages show text only. Its text still shows.                                                                               |
| **Approve media**                  | Shows the instance's images again, after a quarantine or a purge.                                                                                                                                |
| **Purge media**                    | Marks the instance's media **media purged** and records when. Its images stay hidden, as with a quarantine, until you press **Approve media**.                                                   |
| **Pause inbox** / **Resume inbox** | While paused, your inbox asks this instance to try again later (503). Nothing it sends is lost on its side.                                                                                      |
| **Block** / **Unblock**            | Refuses everything the instance sends, sends nothing to it, leaves its people's and communities' posts out of feeds, hides its images and leaves its communities out of the community directory. |

Quarantining media here is about one instance's images. It is not the same as an uploaded image held for review on the **Media** tab. See [Media scanning](/administering/media-scanning/).

### Block an instance in advance

Use **Block a host** at the top of the page to block an instance your server has not seen yet. Type its host, such as `example.social`, or paste a link to it, add an optional **Reason**, and press **Block**.

Every change on this tab is written to the modlog as "Changed peer controls", in an entry only admins see.
