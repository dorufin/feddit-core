import { type } from 'arktype';
import { Uuid } from '../ids.ts';
import { siteImageSlots } from '../site-images.ts';
import { siteSettings } from '../site-settings.ts';

// Owned by lane ADM (wave 3).
/** Keys taken out of the contract that events already in the outbox may still name: `site.width`, the old width preset. */
const retiredKeys = ['site.width'] as const;
const SiteSettingKey = type.enumerated(...(Object.keys(siteSettings) as (keyof typeof siteSettings)[]), ...retiredKeys);

export const events = {
  /** One or more site settings changed value; the modlog row (public: false) holds each key's before and after. */
  'settings.updated': type({ type: "'settings.updated'", v: '1', keys: SiteSettingKey.array(), actorId: Uuid, modlogId: Uuid }),
  /** Google sign-in's stored configuration changed (identity/google-config.ts); the modlog row (public: false) holds what changed, never the secret. */
  'settings.google_changed': type({ type: "'settings.google_changed'", v: '1', actorId: Uuid, modlogId: Uuid }),
  /** One custom code field changed (core settings/custom-code.ts); the modlog row is public, its text before and after for admins only. */
  'settings.custom_code_changed': type({
    type: "'settings.custom_code_changed'",
    v: '1',
    field: "'header' | 'footer' | 'css'",
    actorId: Uuid,
    modlogId: Uuid,
  }),
  /** The sidebar's layout was saved or restored to the default (core settings/sidebar.ts); the modlog row (public: false) holds it before and after. */
  'settings.sidebar_changed': type({ type: "'settings.sidebar_changed'", v: '1', actorId: Uuid, modlogId: Uuid }),
  /** The site's logo, dark logo or favicon was set or cleared (core settings/site-images.ts); the modlog row (public: false) holds the picture's hash, type and size before and after. */
  'settings.site_images_changed': type({
    type: "'settings.site_images_changed'",
    v: '1',
    slot: type.enumerated(...siteImageSlots),
    actorId: Uuid,
    modlogId: Uuid,
  }),
  /** A CMS page's draft was saved, or its live revision was published or withdrawn; revisionId is null unless published. */
  'page.changed': type({
    type: "'page.changed'",
    v: '1',
    slug: 'string',
    language: 'string',
    change: "'saved' | 'published' | 'unpublished'",
    revisionId: Uuid.or('null'),
    actorId: Uuid,
  }),
};
