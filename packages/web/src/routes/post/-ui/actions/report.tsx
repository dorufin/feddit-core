import type { ContentActionProps } from '../../../-actions/props.ts';
import { ContentReport } from '../../../report/-ui/slots.tsx';

/** The Report action on the post page (lane REP), as a link to the form for a browser without scripts (post-menu.tsx has it with them). */
export function PostReport(props: ContentActionProps) {
  return <ContentReport {...props} />;
}
