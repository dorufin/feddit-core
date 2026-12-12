---
title: What feddit-core is
description: An overview of feddit-core, the open-source software for federated link-sharing communities.
sidebar:
  order: 1
---

feddit-core is open-source, Reddit-style community software that federates over ActivityPub. People join communities, share links and posts, discuss them in threaded comments and vote on what rises. Each feddit-core server (an instance) talks to the rest of the threadiverse, so a community on one server can be followed from Lemmy, PieFed or Mbin, and the other way round. It is written in TypeScript, and its flagship instance is feddit.com.

## Who it is for

- **People who want to run a community site** that is their own and still part of a wider network. The [Self-hosting](/self-hosting/requirements/) section covers what an instance needs.
- **Moderators and admins** who need real tools: moderation actions with a public log, reports, bans, invite-only registration and media scanning.
- **Developers** who want to read or change the code. The [Contributing](/contributing/development-setup/) section starts there.

## What it does today

- **Communities and feeds.** Communities with their own moderators, and feeds of your subscriptions, everything on the instance, everything it knows of, what is popular and the communities you moderate. A Home feed of everything it knows of replaces the all and popular feeds, and Atom feeds let anyone follow Home, Local, a community or a person in a feed reader (next release).
- **Posts and comments.** Link, text and image posts, Markdown formatting, threaded comments, up and down votes, saved posts, mentions and notifications.
- **Accounts.** Profiles, settings, two-factor sign-in and blocks. Sign-in with an emailed code or link or with Google, and accounts without a password (next release).
- **Moderation and administration.** Removing, restoring, locking and pinning, community and site bans, a moderation log, reports that reach the right moderators, site settings, registration and invites, peer instance controls, media scanning and the instance's legal pages. Pinning posts to the top of a community or of Home from the website, and custom code (an admin's own HTML and CSS on the site's pages) (next release).
- **Federation.** feddit-core serves its people and communities as ActivityPub actors, with WebFinger and NodeInfo, signs what it delivers and checks the signatures of what it receives. Its inbox handles `Create`, `Update`, `Delete`, `Undo`, `Like`, `Dislike`, `Announce`, `Lock`, `Add`, `Remove`, `Block`, `Follow`, `Accept`, `Reject` and `Flag`. A public, top-level microblog post (a `Note` that replies to nothing) addressed to a community on the instance becomes a post in that community. Its federation is tested against Lemmy, PieFed and Mbin in a local lab. The [Federation](/federation/overview/) section has the details.
- **Two languages.** The interface ships in English (en-US) and German (de-DE), chosen from the browser's language preferences.
- **Pages that work without JavaScript.** Every page renders on the server and is readable without scripts; forms post as plain HTML forms, and scripts add interactivity on top.
- **An API (next release).** A token-authenticated JSON API under `/api/v1`, for scripts, bots and tools. It is off by default, until an admin turns it on. The [API](/api/getting-started/) section describes it.

## What it does not do

- No private messages. Lemmy's private messages (`ChatMessage`) are not imported.
- No polls. PieFed's polls (`Question`) are not imported.
- Boosts are not read: an `Announce` by a person, or one that names a post only by its address, is skipped.

## How the pieces fit

An instance is one Docker image that runs as three processes: `web` serves the pages and the ActivityPub endpoints, `worker` runs the background work (federation delivery among it), and `migrate` applies database migrations before an upgrade. They share a PostgreSQL database, store uploads in an S3-compatible object store and send mail over SMTP. Every change a person makes is written together with an event in an outbox table, in one transaction, and the worker picks the events up from there, so a delivery to another server never holds up a page. [Architecture and boundaries](/contributing/architecture/) explains the code side, and [Requirements](/self-hosting/requirements/) the operator side.
