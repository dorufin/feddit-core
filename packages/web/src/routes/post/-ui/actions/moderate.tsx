import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import type { ContentActionProps } from '../../../-actions/props.ts';
import { ContentModerate } from '../../../modlog/-ui/content-moderate.tsx';

/**
 * Remove or restore, and ban the author from the community (lane MODF), as panels in the post: the forms
 * for a browser without scripts. With scripts the page's aside and the action row's Mod tools open them in
 * dialogs (mod-tools.tsx), so these are hidden while the page hydrates (post.css) and gone once it has.
 */
export function PostModerate(props: ContentActionProps) {
  const hydrated = useHydrated();
  return hydrated ? null : <ContentModerate kind="post" {...props} />;
}
