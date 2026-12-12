---
title: Kill switches
description: The switches that pause registration, posting, uploads, remote media, the inbox, federation and the API, and when to use each.
sidebar:
  order: 3
---

The **Kill switches** section at the bottom of the **Settings** tab (`/admin/settings`) turns a whole feature off or on with one button. Use them in an emergency, such as a spam wave, an attack or a problem with another instance, or during maintenance.

Each switch shows its state, **On** or **Paused**, a line saying what it does now, and one button. Each button is written to the modlog and takes effect at once, except the API switch, which takes a few seconds. Pressing a button twice does nothing more: it asks for the state the switch should have.

## The switches

| Switch                   | Default | Pausing stops                                                                                      | Keeps working                                                                               |
| ------------------------ | ------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| **Registration**         | On      | Every sign-up, invites included.                                                                   | Everyone who has an account.                                                                |
| **Posting**              | On      | New posts and comments by people on this instance, admins included.                                | Posts and comments from other instances keep arriving.                                      |
| **Image uploads**        | Off     | New image uploads.                                                                                 | Images already posted stay.                                                                 |
| **Remote media**         | On      | The image proxy and link previews fetching images from other instances. Posts show a link instead. | Text from other instances.                                                                  |
| **Inbox**                | On      | Accepting activities from other instances. The inbox answers 503 with Retry-After.                 | Other instances keep their activities and try again later, so nothing is lost.              |
| **Sending and fetching** | On      | Every request to other instances: nothing is sent and nothing is fetched.                          | Deliveries wait and go out when you resume. Incoming activities that need a fetch wait too. |
| **API**                  | Off     | Every API request, and creating API tokens.                                                        | Tokens are kept and work again when you turn it on. Members can still revoke theirs.        |

The button names follow the switch: **Pause registration** and **Resume registration**, **Pause posting**, **Turn uploads off** and **Turn uploads on**, **Pause remote media**, **Pause inbox**, **Pause sending and fetching**, and their **Resume** counterparts, and **Turn the API off** and **Turn the API on**.

## When to use each

**Registration.** Pause it to stop new accounts at once, for example during a wave of spam sign-ups. People with an invite link cannot sign up while it is paused. Members still sign in. From the next release, an emailed sign-in code is not sent to an address with no account, and Google sign-in for such an address says sign-up is paused. See [Registration and invites](/administering/registration-and-invites/#signing-up-with-email-or-google). To limit how many accounts exist instead, use the account cap. See [Registration and invites](/administering/registration-and-invites/).

**Posting.** Pause it when you need the instance read-only for its own people, for example while you deal with an incident. Members who try to post or comment are refused.

**Image uploads.** This switch starts off. Leave it off until media scanning is set up: with uploads on and no scanner configured, every upload is refused with "Images cannot be checked right now. Try again later." While uploads are off, members see "Image uploads are switched off for now. Link to an image instead." See [Media scanning](/administering/media-scanning/).

**Remote media.** Pause it to stop your server from fetching images hosted elsewhere, for example when a flood of harmful images is arriving from other instances. While it is paused, link posts are published without a preview. To hide media from one instance only, quarantine its media on the **Peers** tab instead. See [Peers](/administering/reports-bans-peers/#peers).

**Inbox.** Pause it to stop taking in activities while keeping other instances' copies safe, for example during maintenance or an inbound flood. They retry later.

**Sending and fetching.** Pause it to stop all outgoing traffic, for example while you fix a delivery problem. Deliveries queue up and go out when you resume.

:::note
This arrives in the next release of feddit-core.
:::

**API.** This switch starts off: the [API](/api/getting-started/) exposes nothing until you turn it on. Turn it off to stop every app and script at once, for example when a token is being misused and you cannot reach its owner. Within a few seconds every API request is refused with `404` and the code `api.disabled`, and members cannot create tokens. Tokens are not revoked: they work again when you turn the API back on. While it is off, the **API tokens** tab still shows for members who have tokens, so they can revoke them.

:::tip
To act on one other instance rather than all of them, use the **Peers** tab: you can pause one instance's inbox or block it entirely. See [Peers](/administering/reports-bans-peers/#peers).
:::

A site admin's token with the `admin:settings` scope can also change the switches through the API. See [Moderation and admin](/api/moderation-and-admin/).

The **Media** tab also shows whether **Uploads** and **Remote media** are on or off, with a link back to Settings.
