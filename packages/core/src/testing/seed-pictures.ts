import { localInstance } from '../db/local-instance.ts';
import { closePools } from '../db/pools.ts';
import { db } from '../db/read.ts';
import { PASSWORD, seedAccount } from './seed-a.ts';
import { seedPost } from './seed-az.ts';
import { seedReply } from './seed-d.ts';
import { seedActor } from './seed.ts';

// Posts and comments with pictures, for the specs of the viewer on a post's page (e2e/post/picture.spec.ts and
// e2e/comments/pictures.spec.ts), on the lane database. `node packages/core/src/testing/seed-pictures.ts` prints the
// posts' ids. The pictures are this instance's own under /media, which the specs answer for themselves.
try {
  const suffix = Math.random().toString(36).slice(2, 8);
  const local = await localInstance(db());
  const instance = { ...local, domain: new URL(local.origin).host, local: true };
  const author = await seedActor(instance, 'Person', `pic_${suffix}`);
  const picture = (name: string) => `${local.origin}/media/${name}.svg`;
  // A description with a picture, which Create post shows beside the form, in a sheet of its own on a phone.
  const community = await seedActor(instance, 'Group', `pics_${suffix}`, { summaryMd: `Tag it like this: ![A tag](${picture('tall')})` });
  const reader = await seedAccount(`picr_${suffix}`);
  const img = (name: string, alt: string, rest = '') => `<img src="${picture(name)}" alt="${alt}"${rest}>`;
  // A body kept as HTML, as another server's is: Markdown of our own has no inline spoiler.
  const html = (contentHtml: string) => ({ bodyMd: null, contentHtml });
  const filler = (count: number) => '<p>A line of the text around it.</p>'.repeat(count);

  const image = await seedPost(instance, community, author, {
    title: `Picture ${suffix}`,
    url: picture('wide'),
    urlContentType: 'image/png',
    bodyMd: 'A line of the text around it.\n\n'.repeat(30),
  });
  const described = await seedPost(instance, community, author, {
    title: `Described ${suffix}`,
    url: picture('wide'),
    urlContentType: 'image/png',
    altText: 'A road across the plain',
  });
  const text = await seedPost(instance, community, author, {
    title: `Pictures in text ${suffix}`,
    ...html(
      `${filler(12)}<p>${img('wide', 'A hill at dusk')}</p><p>${img('tall', '')}</p>` +
        `<p>Smile ${img('emoji', ':smile:', ' class="emoji"')} and <a href="https://example.test/linked">${img('wide', 'Linked')}</a></p>` +
        `<p>Covered <span class="spoiler">the end ${img('tall', 'The end')}</span></p><p>${img('missing', 'Lost')}</p>${filler(20)}`,
    ),
  });
  const thread = await seedPost(instance, community, author, { title: `Pictures in comments ${suffix}`, bodyMd: 'Below.' });
  const comments = [];
  for (let index = 0; index < 12; index++)
    comments.push(
      await seedReply(
        instance,
        thread,
        null,
        author,
        index === 6 ? { bodyMd: `Look at this.\n\n![A tower](${picture('tall')})` } : { bodyMd: `Comment ${index}` },
      ),
    );
  console.log(
    JSON.stringify({
      suffix,
      community: community.name,
      reader: { name: reader.name, password: PASSWORD },
      image: image.id,
      described: described.id,
      text: text.id,
      thread: thread.id,
      comment: comments[6]!.id,
    }),
  );
} finally {
  await closePools();
}
