---
title: Mail
description: How to connect an outgoing mail server for sign-in, verification and password reset mail.
sidebar:
  order: 5
---

feddit-core sends two kinds of mail: the email verification link and the password reset link. It sends them through an SMTP server you provide.

From the next release it also sends:

- **sign-in and sign-up email**: a link and a 6 digit code, titled "Sign in to example.social" or "Create your example.social account" with your site's host. Members can sign in with these at any time, and members without a password depend on them;
- **codes that confirm an action**, for members without a password: adding a password, linking Google, turning two-factor on or off, and deleting the account.

## Connect a mail server

Set these on web (and on the backup service, if you want its alerts):

```sh
SMTP_URL=smtps://<user>:<password>@smtp.example.net
MAIL_FROM=example.social <no-reply@example.social>
```

- `SMTP_URL` takes `smtp://host:port` or `smtps://user:password@host`. Prefer `smtps://` whenever the server is not on your own private network, so the login and the links travel encrypted.
- `MAIL_FROM` is optional. Without it, mail comes from `<host> <no-reply@<host>>`, where `<host>` is your public origin's host. Use an address your mail provider allows you to send from, with the domain's SPF and DKIM records set up, or receivers may reject it.

## What happens without it

Without `SMTP_URL`, nothing is sent:

- When someone asks for a new verification link, the form shows a mail error.
- The verification link sent at sign-up and the password reset mail fail silently for the person: the failure appears only in the web log. Reset mail is sent in the background so that the form answers the same way whether or not an account uses the address.

- (next release) Sign-in and sign-up email fails silently too: the page shows **Check your email** as usual, and the failure appears only in the web log. Only members with a password or a linked Google account can sign in.
- (next release) When a member asks for a code to confirm an action, the form shows "We could not send the email. Try again in a minute."

Set up mail before you open sign-ups.

## Time limits

A send that the mail server does not answer fails instead of hanging: 10 seconds to connect and get the greeting, 20 seconds of silence for each later reply, and 2 minutes for the whole send.

## Check it

1. Signed out, use the password reset form with the address of an account you own, such as the first admin's.
2. If no mail arrives, look for the send error in the web log:

```sh
docker compose logs --since 10m web
```
