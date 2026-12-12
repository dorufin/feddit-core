---
title: The modlog for admins
description: What the modlog shows an admin, which entries stay private, and how trusted instances decide whose reasons are shown.
sidebar:
  order: 10
---

The modlog (`/modlog`) records moderation and admin actions. Everyone can read its public entries. For what it records and how to read it, see [Modlog](/moderating/modlog/). This page covers what is different for a site admin.

## What you see as an admin

Signed in as an admin, the modlog says "Moderator view: private rows and reasons included." You see:

- every public entry;
- private entries from every community, marked **[mods only]**;
- the private site-wide entries: changes to settings, pages and peers, and decisions and blocked hashes on the **Media** tab.
- (next release) the code before and after each custom code change.

Community moderators see private entries only for the communities they moderate. Signed-out visitors and members see public entries only.

## Your own actions

| Action                                                      | Logged as                                                                    | Public?                                                           |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Saving settings, publishing the banner, a kill switch       | Changed site settings                                                        | Never                                                             |
| Publishing or unpublishing a page                           | Published a page, Changed a page                                             | Never                                                             |
| A change on the Peers tab                                   | Changed peer controls                                                        | Never                                                             |
| Banning or lifting a ban from the instance                  | Banned from this instance, Lifted an instance ban                            | Yes, unless you turn off **Show the reason in the public modlog** |
| Removing content from the report queue                      | Removed post, Removed comment                                                | Yes from the Open tab, never from Escalated or Admins only        |
| Pinning a post to Home or taking the pin off (next release) | Pinned to Home, Unpinned from Home                                           | Yes                                                               |
| Saving a field on the Custom code tab (next release)        | Changed the custom header, Changed the custom footer, Changed the custom CSS | Yes, without the code: only admins see it before and after        |

A settings entry records each changed setting's value before and after.

When you ban someone, lift a ban, or remove a post or comment with its mod tools, **Show the reason in the public modlog** is on by default. Turning it off leaves the whole entry out of the public log; moderators and admins still see it. A reason kept out of the public log is also not sent to other instances.

## Reasons from other instances

Entries can come from other instances, such as a removal in one of their communities. Whether the reason shows depends on **Trusted for modlog reasons** in [Site settings](/administering/site-settings/#federation):

- Reasons written on your own instance always show.
- Reasons from another instance show when that instance is on the trusted list. For an action a community announced on behalf of a moderator elsewhere, the community's instance must be on the list too.
- Reasons from any other instance are marked **[withheld]** ("reason from an instance this server does not trust"), for everyone, admins included.

Add an instance to the list when you trust its moderators' reasons enough to show them to your readers.
