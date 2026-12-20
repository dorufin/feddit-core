import type { PostView } from '@feddit-core/schema/views';
import { useRouter } from '@tanstack/react-router';
import { SaveForm } from '../../../saved/-ui/save-form.tsx';
import { savable } from './menu-actions.ts';

/**
 * Save or Unsave the post (lane f-saves) as a plain form, for a browser without scripts: with scripts the
 * header's More menu has it (post-menu.tsx). Hidden on a withheld post unless it is saved, so a save can
 * still be dropped. After the change the page's data reloads, so the control reads the new state.
 */
export function PostSave({ post, withheld, back }: { post: PostView; withheld: boolean; back: string }) {
  const router = useRouter();
  if (!savable(post, withheld)) return null;
  return <SaveForm postId={post.id} title={post.title} saved={post.saved === true} back={back} onDone={() => router.invalidate()} />;
}
