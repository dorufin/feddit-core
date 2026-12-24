import { type } from 'arktype';
import { Uuid } from '../ids.ts';

export const events = {
  /** A custom page's draft was saved, or the page was published, unpublished or deleted; revisionId is null unless published. */
  'custom_page.changed': type({
    type: "'custom_page.changed'",
    v: '1',
    pageId: Uuid,
    change: "'saved' | 'published' | 'unpublished' | 'deleted'",
    revisionId: Uuid.or('null'),
    actorId: Uuid,
  }),
};
