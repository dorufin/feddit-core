---
title: Modlog
description: What the moderation log records, who can read each entry, and how to filter it.
sidebar:
  order: 3
---

The modlog is the public record of moderation on the site. Anyone can read it, signed in or not.

Open **Modlog for this community** on a community's page for that community's entries, or go to `/modlog` for the whole site.

## What it records

| Group           | Entries                                                                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Removals        | Removed post, Removed comment, Restored post, Restored comment                                                                                                  |
| Bans            | Banned from community, Lifted a community ban, Banned from this instance, Lifted an instance ban                                                                |
| Locks and pins  | Locked post, Unlocked post, Pinned post, Unpinned post, and (next release) Pinned to Home, Unpinned from Home                                                   |
| Community edits | Created community, Edited community, Changed a moderator                                                                                                        |
| Site changes    | Changed site settings, Published a page, Changed peer controls, and (next release) Changed the custom header, Changed the custom footer, Changed the custom CSS |

Each entry shows:

- the action and when it happened (times are in UTC);
- what it was about: a post, comment, person, community or instance, with its author and community;
- who did it;
- the reason, or "none given";
- for a ban, how long it lasts, and how many posts and comments it removed.

The modlog says what was removed and why, not what it said. A removed post's title shows as "(hidden while removed)" to anyone but the moderators of its community and site admins.

## Who sees what

Most entries are public. An entry is private when the moderator turned off **Show the reason in the public modlog**. Site changes, such as changes to the site settings, pages and peer controls, are always private, and so are some other decisions by site admins. From the next release, changes to the custom code are public, while only admins see the code before and after.

| Reader                     | Sees                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| Anyone                     | Every public entry                                                                        |
| A person an entry is about | Also the private entries about them: their bans, and removals of their posts and comments |
| A community's moderators   | Also the private entries of the communities they moderate                                 |
| Site admins                | Every entry                                                                               |

Moderators and admins see a line at the top: "Moderator view: private rows and reasons included." Private entries are marked **[mods only]**.

## Entries from other servers

Some entries record what moderators on other servers did, for content this server holds.

- They are marked **[relayed]**.
- To readers who are not staff, the moderator shows as "a moderator on" their server.
- If this server does not trust the server the reason came from, the reason is withheld and the entry is marked **[withheld]**. Site admins choose which servers are trusted.

## Filter the log

The panel beside the log has two filters, each with a count:

- **Community**: **All**, one community, or **Remote copies**: actions taken on other servers.
- **Action**: one of the groups above.

**Clear filters** shows everything again. Use **Older** and **Newest** to move through the pages.
