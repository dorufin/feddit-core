---
title: Known quirks
description: Behaviours of other servers that affect federation with feddit-core, and how feddit-core handles them.
sidebar:
  order: 7
---

The entries for Lemmy, PieFed and Mbin were observed in feddit-core's interoperability runs against Lemmy 0.19.21, PieFed 1.8.11 and Mbin 1.11.0 (see [Compatibility](/federation/compatibility/)), or in documents captured from those servers. The last two sections describe how feddit-core treats software it is not tested against. Each entry says what feddit-core does about it. Other versions may behave differently.

## Lemmy 0.19

- **Strict parsing.** Lemmy rejects documents whose shape differs from its own: one-element arrays collapsed to a value, missing terms, or `Announce(Page)`. feddit-core therefore sends Lemmy's dialect to every server and relays other servers' activities byte for byte.
- **Delete addressing.** Lemmy requires the full Public IRI in a `Delete`'s `to`. feddit-core always sends it.
- **Locks and pins.** Lemmy leaves `commentsEnabled` and `stickied` off its `Page` and federates `Lock` and the featured collection instead. feddit-core reads locks and pins only from those activities and ignores the flags on any server's `Page`.
- **Vote undo.** Lemmy's `Undo(Like)` embeds a newly minted `Like` id, not the original. feddit-core matches votes by voter and target.
- **Community edits.** Lemmy refuses an `Update(Group)` whose actor is the community itself, reading the embedded object as a person (`400 unknown variant "Group"`). feddit-core sends a community edit as Lemmy does: an `Update(Group)` by the moderator, announced by the community.
- **Account deletion.** Lemmy keeps a deleted person's posts unless the `Delete` carries `removeData: true`. feddit-core sends `removeData: false`, because deleting a feddit-core account keeps its content.
- **Remote site bans.** Lemmy refuses a remote server's site ban of its own user by design (`400 Site bans from remote instance can't affect user's home instance`). The ban still applies on feddit-core.
- **First contact.** Lemmy's outbound worker for a newly seen server starts on a timer of about a minute and skips activities queued before it started, so the first activities Lemmy sends a new feddit-core server can be lost.
- **Bans and subscriptions.** A community ban on Lemmy drops the banned user's subscription. If nobody on Lemmy follows the community after that, Lemmy rejects the community's `Announce`s with `CommunityHasNoFollowers`.
- **Two copies of each post.** Lemmy sends every follower both `Announce(Create(Page))` and `Announce(Page)`. feddit-core stores whichever arrives first and treats the other as a repeat.

## PieFed 1.8

- **Unbans are not federated.** When a community ban lifts on PieFed, feddit-core is never told, so the ban stays recorded on feddit-core until it expires.
- **Site bans go to selected software only.** PieFed sends a site ban only to servers whose NodeInfo names certain threadiverse software, so feddit-core never hears of one.
- **Follow right after unfollow.** PieFed drops a `Follow` that arrives within seconds of an `Undo(Follow)` from the same person.
- **New remote authors.** PieFed answers `200` to every post from a remote account in its first day but shows only some of them.
- **Batched announces.** PieFed may send one `Announce` carrying many activities (FEP-1a11). feddit-core applies up to 200 members, each on its own.
- **Image attachments** may arrive without `mediaType`; feddit-core still treats the post as an image post.

## Mbin 1.11

- **No announces.** Mbin sends a magazine's `Create`, `Update` and `Delete` straight to remote subscribers instead of announcing them. feddit-core accepts such an activity when it is signed on the magazine's own host, addressed to the magazine, and the magazine is followed on feddit-core.
- **Comment Delete addressing.** Mbin addresses a comment's `Delete` to the post's author before the magazine. feddit-core looks for the community among every addressee.
- **Moderation.** A moderator's trash is a bare `Delete` with no reason, which feddit-core applies as a removal. Restoring sends nothing. Mbin does not apply feddit-core's undo of a removal.
- **Likes** are treated by Mbin as favourites.
- **Boosts** are an `Announce` of a bare IRI by a person, which feddit-core ignores (`announce.bare_iri`).
- **Repeat suppression.** Mbin posts a given activity id to an inbox at most once every 45 minutes, and sends no new `Follow` when a user subscribes again after unsubscribing.
- **Shapes.** Magazines live at `/m/<name>` and name their moderators collection in `moderators`; the shared inbox is `/f/inbox`; language comes as `contentMap`.

## How feddit-core treats Mastodon-like software

No Mastodon-like server is run in the tests. What follows is feddit-core's behaviour toward servers whose NodeInfo names Mastodon-like software (listed on [Delivery](/federation/delivery/)), checked only against a scripted peer that presents itself as Mastodon.

- Such servers are sent `Announce(Page)` for a new post, never `Announce(Create(Page))`, and none of a community's other announced traffic.
- A feddit-core community's edit reaches them as the community's own `Update(Group)`.
- A deleted post's boost is taken back with `Undo(Announce)`, and a restored post is not sent again.
- An account's `Delete` of itself that arrives after the account is gone, when its key can no longer be fetched, is answered `202`.
- `discoverable` and `indexable` are always sent, so an absent flag is never read as an opt-out.
- A followers-only or direct status is refused (`content.not_public`); a status with Public in `cc` is accepted.

## Other shapes feddit-core reads

- Some servers use JSON-LD compaction and send `as:Public` or `Public` for the Public collection, or a single value where Lemmy sends an array. feddit-core reads all of these.
- Some servers publish a key at its own URL (with no fragment) that names its `owner`. feddit-core resolves the owner and takes the key from the owner's document.
- PeerTube-style objects may list a `Person` and a `Group` in `attributedTo`; feddit-core takes the `Person` as the author.
- A site ban that ends in the year 2100 or later, the way PieFed writes a permanent ban, is stored as permanent.
