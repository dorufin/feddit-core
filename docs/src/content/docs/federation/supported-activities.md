---
title: Supported activities
description: The activities feddit-core accepts and sends, by activity and object type, and what it does with each.
sidebar:
  order: 3
---

Both tables follow the code that handles each type. Shapes of what feddit-core sends are on [Objects and signing](/federation/objects-and-signing/); why an accepted request can still change nothing is on [Inbox and refusals](/federation/inbox-and-refusals/).

## Inbound

Every activity must come from its actor's own origin (the activity id and the actor share an origin), and an object it creates or updates must live on the author's origin and be attributed to the actor. Content in a remote community counts only through that community's `Announce`, or straight from the community's own host as described in the [Overview](/federation/overview/#the-community-relay).

| Activity        | Object                                                          | What feddit-core does                                                                                                                                                                                                       |
| --------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Create`        | `Page`, `Article`, `Video`                                      | Stores a post in the community named by `audience`, else by the first non-Public, non-followers address in `to` and `cc`. Link from the first `Link` or `Image` attachment, preview from `image`.                       |
| `Create`        | `Note` with `inReplyTo`                                         | Stores a comment under the post or comment it replies to. If the parent is not held yet, the activity waits (`target.missing`) and is applied when the parent arrives.                                                  |
| `Create`        | `Note` without `inReplyTo`                                      | When it is addressed to a community on this server, stores it as a post titled with the first line of its text (at most 200 characters). Otherwise skipped.                                                             |
| `Create`        | `Question`                                                      | Skipped: polls are not stored.                                                                                                                                                                                          |
| `Update`        | `Page` or `Note`                                                | Edits the stored post or comment. One that is not held yet is stored as if created. An edit that would now be refused as new (no longer public, made NSFL, or NSFW while not accepted) removes the stored copy instead. |
| `Update`        | `Person`, `Group`, `Application`, `Service`                     | Updates the stored profile. Accepted from the actor itself, or for a community, from a moderator's `Update` that the community announces (which never changes the stored key). Unknown actors are skipped.              |
| `Delete`        | A post or comment, by its author, no `summary`                  | Deletes it. The author can take it back with `Undo(Delete)`.                                                                                                                                                            |
| `Delete`        | A post or comment, by anyone else                               | A moderator's removal, with `summary` as the reason, if the actor may moderate the community. `Undo(Delete)` restores it.                                                                                               |
| `Delete`        | The actor itself                                                | Deletes the remote account or community. With `removeData: true` its content is removed too. `Undo(Delete)` brings the actor back; removed content stays removed.                                                       |
| `Like`          | A post or comment                                               | Upvote. Votes are matched by voter and target, never by the `Like` id.                                                                                                                                                  |
| `Dislike`       | A post or comment                                               | Downvote, matched the same way. A vote in the other direction replaces the earlier one.                                                                                                                                 |
| `Follow`        | A local community                                               | Records the follow and sends `Accept`, unless the follow is refused (a follower banned from the community, for one); a refused follow gets no answer. A `Follow` of anything else is skipped.                           |
| `Accept`        | The embedded `Follow` of a feddit-core user                         | Marks the follow accepted when the `Follow` id, its follower and the accepting community all match the stored follow. An `Accept` naming its `Follow` by IRI only is skipped.                                           |
| `Reject`        | The `Follow` (embedded or by IRI)                               | Removes that follow, when it comes from the followed community.                                                                                                                                                         |
| `Announce`      | An activity, by a `Group`                                       | Applies the inner activity as vouched for by the community. An inner activity from another origin is fetched again from its own origin. Skipped when nobody here follows the community.                                 |
| `Announce`      | A bare `Page` or `Note`, by a `Group`                           | Stored like its `Create`; whichever copy arrives first wins.                                                                                                                                                            |
| `Announce`      | An array, `Collection` or `OrderedCollection`                   | A batch: each member (at most 200) is applied as an `Announce` of its own.                                                                                                                                              |
| `Announce`      | Anything, by a `Person`                                         | Ignored: a boost, not a community relay. An `Announce` of a bare IRI and an `Announce` of an `Announce` are skipped too.                                                                                                |
| `Lock`          | A post                                                          | Locks it to new comments, if the actor may moderate the community. `Undo(Lock)` unlocks.                                                                                                                                |
| `Add`           | A post, `target` the community's `featured`                     | Pins the post.                                                                                                                                                                                                          |
| `Remove`        | A post, `target` the community's `featured`                     | Unpins the post.                                                                                                                                                                                                        |
| `Add`, `Remove` | A person, `target` a remote community's moderators collection   | Reads the moderators collection again from the community's origin and mirrors it. The activity itself is not trusted for the list.                                                                                      |
| `Block`         | A person, `target` a community                                  | Bans the person from the community, with `summary` as the reason, `expires` (or PieFed's `endTime`) and `removeData`. A ban that has already ended is skipped. `Undo(Block)` lifts it.                                  |
| `Block`         | A person, `target` an instance root (`/`)                       | A site ban. Accepted only when the actor, the person and the target are all on the sender's own origin: a server can ban only its own people here. `Undo(Block)` lifts a ban the peer set.                              |
| `Flag`          | A post or comment in a community hosted here, or a local person | Opens a report with the category _other_ and `summary` (or `content`) as its details. Content reports go to the community's moderators and the admins, person reports to the admins. Never relayed.                     |
| `Undo`          | `Like`, `Dislike`, `Follow`, `Delete`, `Lock`, `Block`          | Reverses the embedded activity, which must have the same actor. Any other `Undo` is skipped.                                                                                                                            |

Any other activity type is skipped. Activities nested more than three levels deep are refused as malformed.

When feddit-core hosts the community, an accepted post, comment, vote, edit, deletion or moderator action is relayed to the community's followers (see [Delivery](/federation/delivery/#relaying-remote-activity)). Profile edits, follows, reports and site bans are not relayed.

## Outbound

Ids of activities feddit-core sends are `https://<host>/ap/activity/<uuid>`, and each is served at its id except `Flag`. "Community" below means a community hosted on feddit-core; for a remote community, the person's activity goes to that community's inbox instead and its server announces it.

| Event on feddit-core                       | Activity sent                                                                  | Signed by            | Sent to                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------ | -------------------- | ---------------------------------------------------------------------------- |
| New post                               | `Create(Page)`, announced by the community                                     | author, community    | community followers                                                          |
| Post edited                            | `Update(Page)`, announced                                                      | author, community    | community followers                                                          |
| Post deleted by its author             | `Delete` of the post id, announced                                             | author, community    | community followers                                                          |
| Post restored by its author            | `Undo(Delete)` embedding the earlier `Delete`, announced                       | author, community    | community followers                                                          |
| New comment, edited, deleted           | `Create(Note)`, `Update(Note)`, `Delete`, announced                            | author, community    | community followers                                                          |
| Upvote, downvote                       | `Like`, `Dislike`, announced                                                   | voter, community     | community followers                                                          |
| Vote taken back                        | `Undo(Like)` or `Undo(Dislike)` embedding the earlier vote's own id, announced | voter, community     | community followers                                                          |
| Follow of a remote community           | `Follow`                                                                       | person               | the community's inbox                                                        |
| Unfollow of a remote community         | `Undo(Follow)`                                                                 | person               | the community's inbox                                                        |
| A remote actor follows a community     | `Accept` embedding the `Follow`                                                | community            | the follower's inbox                                                         |
| Profile edited                         | `Update(Person)`                                                               | person               | every server feddit-core trades follows with                                     |
| Community edited                       | `Update(Group)` by the editing moderator, announced                            | moderator, community | community followers                                                          |
| Account deleted                        | `Delete` of the actor, `removeData: false`                                     | person               | every server feddit-core trades follows with                                     |
| Moderator removes a post or comment    | `Delete` with the reason in `summary`, announced                               | moderator, community | community followers                                                          |
| Moderator restores it                  | `Undo(Delete)`, announced                                                      | moderator, community | community followers                                                          |
| Post locked, unlocked                  | `Lock`, `Undo(Lock)`, announced                                                | moderator, community | community followers                                                          |
| Post pinned, unpinned in the community | `Add`, `Remove` with `target` the `featured` collection, announced             | moderator, community | community followers                                                          |
| Moderator added, removed               | `Add`, `Remove` with `target` the `moderators` collection, announced           | moderator, community | community followers                                                          |
| Community ban, unban                   | `Block` with `target` the community, `Undo(Block)`, announced                  | moderator, community | community followers                                                          |
| Site ban, unban                        | `Block` with `target` the instance actor, `Undo(Block)`; not announced         | moderator            | every server feddit-core trades follows with, except blocked ones                |
| Report forwarded by the reporter       | `Flag`                                                                         | reporter             | the remote community's inbox, and the remote author's server when it differs |

Details:

- **Reasons.** A removal, restoration, ban or unban carries the moderator's reason only when the moderation log entry is public. Otherwise it is sent without `summary`.
- **Moderation** is sent only for communities hosted on feddit-core. A moderator's action in a remote community is the remote server's to send.
- **Comment restoration** by its author is not federated.
- **Community edits** go out as Lemmy, PieFed and Mbin send theirs: an `Update(Group)` by a person, announced. Mastodon-like followers instead get the community's own `Update(Group)`, and so does everyone when the community has no local moderator.
- **Mentions.** A remote person named in a post or comment who is not reached by any `Announce` is sent the author's own activity directly, and later edits, deletions and removals of it the same way.
- **Unanswered follows** are sent again with a fresh `Follow` id 5 and 15 minutes after the first, then stay pending.
- **Reports** are forwarded only when the reporter asks, and never for categories that stay with the admins. The `Flag` `summary` is the category's label, `" - "`, and the reporter's details.
- **Mastodon-like followers** get a reduced set; see [Delivery](/federation/delivery/#mastodon-like-followers).
