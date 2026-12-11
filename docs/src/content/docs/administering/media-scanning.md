---
title: Media scanning
description: How uploaded images are checked before they can be posted, and how admins review the ones a scan holds back.
sidebar:
  order: 6
---

Every image a member uploads is checked before it can be posted. The **Media** tab (`/admin/media`) is where you review the images a check held back, manage the list of blocked images and see the scanner's state. It is for admins only. It shows facts about each image and never the image itself.

## How an upload is checked

When a member uploads an image, feddit-core stores it and checks it at once:

1. against your list of blocked image hashes, always first;
2. then by the external scanner the server is configured with.

There are three outcomes:

- **Clean**: the upload completes and the member can post the image.
- **Match**: the image is quarantined for your review. The member sees "This image cannot be posted." They are not told why.
- **No verdict** (the scanner is not configured, is unreachable or gives no answer in time): the upload fails and its file is deleted. The member sees "Images cannot be checked right now. Try again later." Nothing is ever posted unchecked.

Uploads need the **Image uploads** switch to be on. It starts off. See [Kill switches](/administering/kill-switches/). The scanner itself is set up on the server; see [Image scanning](/self-hosting/image-scanning/).

## The scanner warning and status

At the top of the tab:

- **No scanner configured.** "Uploads cannot complete until a scanner is configured."
- **Local list only.** Uploads are checked against your blocked list only. This is a development setting.

The status line shows the **Scanner**, whether **Uploads** and **Remote media** are on, and the number of blocked **Hashes**, with a link to Settings.

## The sections

| Section            | What it holds                                                                    |
| ------------------ | -------------------------------------------------------------------------------- |
| **Review**         | Quarantined uploads waiting for a decision.                                      |
| **Failed**         | Scans that ended with no verdict.                                                |
| **Blocked hashes** | Your list of blocked image hashes.                                               |
| **Evidence**       | The record kept for each quarantined image.                                      |
| **Status**         | The scanner, the size of the list, the counts and how long the review window is. |

## Review a quarantined upload

Each item shows its facts: the **Verdict** (an exact or near match, and its classification), the **Source** of the match, the **Uploader**, when it was **Uploaded** and **Quarantined**, its **SHA-256**, its type and size, the **Posts using it**, and the date of its **Auto-block**.

Choose one **Decision**:

| Decision             | What it does                                                                                                                                                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Confirm block**    | The image's hash joins the blocked list and the image file is deleted, unless an AFP hold keeps it. Tick **Also remove posts using it, if any** to remove those posts too. An optional **Note for the evidence log** is kept. |
| **Hold**             | Records a preservation direction: who it is **Directed by** (AFP, NCMEC or NCA), its **Reference** and the date to **Hold until**. Press **Record hold**.                                                                     |
| **Release as clean** | For a false positive. The image is served again and posts using it stay. A note saying why is required.                                                                                                                       |

Only an AFP direction keeps the image file, and the automatic block waits for it. NCMEC and NCA holds keep the record, hashes and log, and the file is deleted as usual. While an AFP hold is in force, only another AFP hold can replace it.

### When nobody decides

An image left undecided is blocked automatically at the end of the review window, as **Confirm block** would block it, unless an AFP hold is in force. Posts using it are not removed. The window is 7 days unless the server sets another; the **Status** section shows it.

## Blocked hashes

The list holds SHA-256 hashes of images that must never be posted. Every upload is checked against it first.

To add one:

1. Enter the **SHA-256** (64 hexadecimal characters).
2. Choose a **Category**: csam, intimate image, violent, spam or other.
3. Write a **Reason**, which is kept in the log.
4. Press **Add and quarantine matches**.

Images already uploaded with that hash are quarantined at once, and the notice says how many.

Press **Remove** on an entry to take it off the list. Removing a hash does not release images already quarantined or blocked.

## Failed scans

A failed scan means no verdict. The file is deleted, the uploader sees a generic error, and nothing is served. The **Failed** section lists failed scans, and the **Status** section counts those of the last 24 hours, so you can spot a scanner outage.

## Evidence

A manifest is the record of one quarantined image: facts about it, never the image. Each shows the upload, the decision (and who made it), what happened to the file (**Held**, **Purged**, **Kept, clean** or **Waiting for the purge**), any hold and its **Retain until** date. Press **View manifest** to open one.

A manifest is deleted after its retention date: 24 months after the decision, or later under a hold.
