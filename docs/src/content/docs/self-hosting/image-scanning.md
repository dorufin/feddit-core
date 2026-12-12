---
title: Image scanning
description: How uploaded images are scanned before anyone can see them, and the settings that control it.
sidebar:
  order: 8
---

Every uploaded image is scanned before it is shown. Nothing serves an image until its scan says it is clean. This page covers the server side; what admins see and decide is in [Media scanning](/administering/media-scanning/).

You need this only if you turn on image uploads. Remote images from other servers are not uploads and are not scanned this way: they pass through the media proxy and are never stored.

## How a scan works

1. The image is stored in the bucket and recorded as pending.
2. Its SHA-256 hash is checked against the instance's own list of blocked hashes. A match quarantines it.
3. Otherwise it is sent to the scanning service. A clean answer lets it be shown.

Scanning fails closed. With no scanning service configured, or on any error, time-out or unexpected answer, the image is marked failed, never clean. If the scan at upload time does not finish, the worker picks the image up once it has been pending for 30 seconds (it looks every 5 seconds) and tries up to 5 times.

A quarantined image waits for an admin's decision. After `MEDIASCAN_UNDECIDED_PURGE_DAYS` days (7 by default) without one, it is blocked and its bytes are deleted, unless a hold that keeps the image is in force.

## Configure the scanning service

:::caution[Draft]
How feddit-core signs in to the scanning service has not been confirmed with a registered account yet. feddit-core sends the user name and password below as HTTP Basic authentication, and has been tested only against a stand-in for the service. If the service expects another sign-in, every scan fails closed and no upload is shown. Make a test upload and check its result on [Media scanning](/administering/media-scanning/) before you announce uploads.
:::

feddit-core's scanning integration talks to Project Arachnid's Shield API. Register an account with that service, then set these on web **and** worker:

```sh
ARACHNID_USERNAME=<user name>
ARACHNID_PASSWORD=<password>
```

Set both or neither: one without the other is an error. Leave `ARACHNID_BASE_URL` unset unless the service gives you another address; it must be HTTPS and carry no user name or password.

Optional:

- `MEDIASCAN_TIMEOUT_MS` (default `8000`): how long the whole scan of a new upload may take.
- `MEDIASCAN_UNDECIDED_PURGE_DAYS` (default `7`): how long a quarantined image waits for a decision.

Never set `MEDIASCAN_LOCAL_ONLY=1` on a real site. It checks only the local hash list and marks everything else clean. It exists for development and tests.

## Turn uploads on

Uploads need [object storage](/self-hosting/object-storage/) and scanning, both set on web and worker. Then an admin turns on the `uploads.enabled` setting in the admin pages. Check the result on [Media scanning](/administering/media-scanning/) with a test upload before you announce it.
