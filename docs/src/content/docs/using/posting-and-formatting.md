---
title: Posting, comments and formatting
description: How to write posts and comments, follow a thread, and format text with Markdown.
sidebar:
  order: 3
---

## Before you post

To post or comment you need to:

- be signed in, with a verified email address (the sign-up mail has the link);
- not be banned from the community or the site.

The site can also have posting switched off. Then no one here can post or comment until it is on again.

Some communities ask for more:

- In an NSFW community, you need to have declared that you are 16 or older.
- If a community's posting is restricted, only its moderators can post. Everyone can still comment.

## Write a post

1. Press **Create post**, or **Create a post in** a community on its page.
2. Under **Community**, choose where to post. Use **Search communities** to find one. The community's rules show beside the form.
3. Choose a **Post type**: **Text**, **Link** or **Image**.
4. Add a **Title**, up to 200 characters.
5. Fill in the rest for the type you chose:
   - **Link**: the **URL**, starting with `http://` or `https://`. The page's title and thumbnail are fetched when you post.
   - **Image**: an **Image file** (JPEG, PNG, WebP or GIF, up to 10 MB, 8192 pixels a side and 40 million pixels in all) and its **Alt text**, up to 1,000 characters, which describes the image for people who cannot see it.
   - **Body**: optional for every type. Markdown, up to 50,000 characters.
6. Tick **NSFW** if the post has nudity or other adult content. It is then hidden behind a click. In an NSFW community every post is marked this way.
7. Press **Post**.

If the site has image uploads switched off, the Image type cannot be chosen. Post a link instead.

:::note
This arrives in the next release of feddit-core.
:::

Posting, commenting and voting can also be automated through the [API](/api/posting-and-your-account/), with text and link posts only.

### Drafts

**Save draft** keeps what you wrote in this browser, one draft per community. When you come back to that community in the form, your draft is back. An image is not kept in a draft. **Discard** throws away what you wrote and leaves the form.

### Preview

The body has a formatting toolbar and a **Write** and **Preview** switch. Preview shows the post as it will look.

## Edit or delete a post

Your own post has **Edit** and **Delete** under it.

- **Edit** opens the post in the form. The post type stays as it is. The post's details then show when it was edited.
- **Delete** takes the post down. Its comments stay. A deleted post shows **Restore**, which puts it back.

A post a moderator removed can no longer be edited, deleted or restored by its author. Only a moderator can restore it.

## Comments

Write in the reply box under the post and press **Reply**. Comments use Markdown too, up to 10,000 characters.

To answer a comment, press **Reply** on it. The reply box then says who you are replying to. Press **post instead** to go back to answering the post.

### Reading a thread

- **Sort** comments by **Hot**, **Top**, **New** or **Old**. Hot is the default.
- Press the arrow beside a comment to collapse or expand it and its replies.
- A comment with a score below -5 starts collapsed.
- Replies are drawn up to 6 levels deep. Below that, **Continue this thread** opens the rest on its own page.
- A reply chain stops at 50 levels. Past that, reply to the comment above instead.
- Badges beside a name: **OP** for the post's author, **MOD** for a moderator, **ADMIN** for a site admin.
- A comment by someone you block keeps its place, but says "Hidden: you blocked this person."
- A deleted or removed comment shows as `[deleted]` or `[removed by a moderator]`. Its replies stay.

A comment's **More actions** menu has **Copy link** and **Share**.

### Edit or delete a comment

**Edit** and **Delete** for your comment are on the comment's own page. To get there, open your profile's **Comments** tab and press **reply** under the comment. Change the text and press **Save**, or press **Delete**.

### Locked posts

A post marked **Locked** takes no new comments, from anyone. You can still vote on it.

## New since your last visit

When you open a post you read before, the thread shows how many comments arrived since your last visit, such as "3 new since your last visit". Press it to jump from one new comment to the next. Each new comment is marked **New**.

- New means: received since your previous visit, written by someone else, and not by someone you block.
- A visit lasts 30 minutes from when it starts. Reloading or coming back within that time is the same visit.
- Opening a single comment's own page does not count as a visit to the thread.
- You need to be signed in.

## Follow a thread

Press the bell, **Follow thread**, at the top of a post. New comments in that thread then come to your [inbox](/using/voting-saved-notifications/#your-inbox). Press it again to stop.

You are not told about comments by people you block.

## Formatting with Markdown

Posts, comments, community descriptions and profile bios use Markdown. HTML is shown as plain text.

| To get                 | Type                                                |
| ---------------------- | --------------------------------------------------- |
| Italic                 | `*italic*` or `_italic_`                            |
| Bold                   | `**bold**` or `__bold__`                            |
| Strikethrough          | `~~gone~~`                                          |
| Subscript, superscript | `H~2~O`, `x^2^`                                     |
| Heading                | `# Heading` (up to six `#`)                         |
| Link                   | `[text](https://example.social)`                    |
| Image                  | `![alt text](https://example.social/picture.png)`   |
| Quote                  | `> quoted text`                                     |
| Bulleted list          | `- item`                                            |
| Numbered list          | `1. item`                                           |
| Code in a sentence     | `` `code` ``                                        |
| Code block             | a line of three backticks before and after the code |
| Horizontal line        | `---` on its own line                               |
| Table                  | pipe tables, with `:---:` to centre a column        |
| Footnote               | `text[^1]`, then `[^1]: the note` on its own line   |
| Line break             | end the line with two spaces or a backslash         |

Web addresses written out become links on their own.

### Spoilers

A spoiler hides text until the reader opens it. The title is optional, and spoilers can sit inside each other.

```md
::: spoiler The ending
They were friends all along.
:::
```

### Mentions

Write `@name@host` to mention a person, for example `@rowan@example.social`. A person on this server gets a notice in their inbox. Only the full form counts: `@rowan` alone stays plain text.

Write `!name@host` to link to a community, for example `!gardening@example.social`.
