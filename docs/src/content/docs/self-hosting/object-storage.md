---
title: Object storage
description: How to connect an S3-compatible bucket for uploaded images.
sidebar:
  order: 6
---

feddit-core stores uploaded images in an S3-compatible bucket. You need one only if you turn on image uploads. Remote images from other servers are not stored: they pass through the media proxy and are never written to the bucket, the database or the disk.

## Before you start

Uploads stay off until an admin turns on the `uploads.enabled` site setting, and it is off on a new instance. A web process that never stores an image never reads the storage variables. Set up [image scanning](/self-hosting/image-scanning/) at the same time: every upload is scanned, and without a scanning service every upload fails closed.

## Create the bucket and key

1. Create a bucket in your object store. feddit-core never creates it: it must exist before the first upload.
2. Create an access key limited to that bucket, with object read, write and delete. It needs nothing else.
3. Keep the bucket private. Visitors never fetch from it directly: web serves each image itself at `/media/<id>`, and only once it has passed scanning.

## Set the variables

Set these on web **and** worker. The worker reads them too, for the scanning backstop and for deleting the bytes of blocked images.

```sh
S3_ENDPOINT=https://s3.example.net
S3_BUCKET=example-social-media
S3_REGION=us-east-1
S3_ACCESS_KEY_ID=<access key id>
S3_SECRET_ACCESS_KEY=<secret key>
```

- `S3_ENDPOINT` is the store's S3 API URL. feddit-core uses path-style addresses (`<endpoint>/<bucket>/<key>`), so the store must accept them.
- `S3_REGION` is whatever your store expects. Some stores take `auto`.
- Objects are stored as `media/<id>.<jpg|png|webp|gif>`.

The variables are checked the first time an image is stored, not at start. A mistake shows as an `invalid storage environment` error in the log on the first upload.

## Turn uploads on

Once storage and scanning are set on web and worker, an admin turns uploads on in the admin pages. See [Media scanning](/administering/media-scanning/).

## Limits

- An uploaded image may be at most 8192 pixels on a side and 40 million pixels in all.
- Each call to the store (connecting, any retry and reading the answer) is abandoned after 30 seconds, so a stalled store cannot hold a request open.

## Back it up

The database backup does not include the bucket. Back the bucket up with your object store's own tools, such as versioning or replication to a second bucket. See [Backups and restore](/self-hosting/backups/).
