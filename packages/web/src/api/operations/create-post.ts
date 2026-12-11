import { createPostAs } from '@feddit-core/core/posts/actions';
import { NewPost as CorePost, normalizeTitle, PostEdit as CoreFields } from '@feddit-core/core/posts/input';
import { NewPost } from '@feddit-core/schema/api/post-writes';
import { PostDetail } from '@feddit-core/schema/api/posts';
import { spendPostBudget } from '../budget.ts';
import { defineOperation } from '../operation.ts';
import { refuse, unwrap } from '../problem.ts';
import { checkedBy, lineFeeds } from './_write-input.ts';
import { precheck, previewOf, writtenPost } from './_write-posts.ts';

const names = { bodyMd: 'body' };

/** A link post's address, null for a text post: only a link post fetches (its preview). */
const linkOf = (body: NewPost) => ('url' in body ? body.url : null);

export const operation = defineOperation({
  method: 'POST',
  path: '/posts',
  scope: 'posts:write',
  outbound: ({ body }) => linkOf(body) !== null,
  summary:
    "Create a text post or a link post in a community, at most 30 an hour per account. A link post gets the linked page's preview, and its title when none is sent (this spends the link-preview budget the website's composer spends).",
  body: NewPost,
  status: 201,
  response: PostDetail,
  handle: async ({ caller, body }) => {
    const link = linkOf(body);
    const title = normalizeTitle(body.title ?? '');
    // The fields as core takes them, checked before anything is asked or fetched; a link post's empty title waits for the preview.
    const fields = checkedBy(
      CoreFields,
      {
        ...(title !== '' && { title }),
        sensitive: body.sensitive ?? false,
        ...(link === null ? { bodyMd: lineFeeds('body' in body ? (body.body ?? '') : '') } : { url: link }),
      },
      names,
    );
    spendPostBudget(caller);
    await precheck(caller, { communityId: body.communityId });
    const preview = link === null ? null : await previewOf(caller, link);
    const named = title || normalizeTitle(preview?.title ?? '');
    if (named === '') refuse('form.invalid', { errors: [{ path: 'body.title', message: 'must be given: the linked page has no title' }] });
    const input = checkedBy(
      CorePost,
      { ...fields, title: named, ...(preview && { thumbnailUrl: preview.thumbnailUrl, urlContentType: preview.urlContentType }) },
      names,
    );
    const created = unwrap(await createPostAs(caller.principal, body.communityId, input));
    return writtenPost(caller, created.id);
  },
});
