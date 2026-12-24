import type { ReactNode } from 'react';
import { actorName, handleHost, neutraliseBidi, type NamedActor } from './names.ts';

export { actorName, handleHost, neutraliseBidi } from './names.ts';

/** Text from another server (a display name) in its own isolated run, its directional controls removed. */
export function BidiText({ text }: { text: string }): ReactNode {
  return <bdi>{neutraliseBidi(text, '')}</bdi>;
}

/**
 * A community or a person as a post's or a comment's line names them: `actorName`, then the site they are on, faint, in
 * parentheses: News (lemmy.example). One on this site has no host in its handle, so it is the name alone. The name and
 * the host are isolated runs, so nothing in a name can move the host.
 */
export function ActorName({ actor }: { actor: NamedActor & { handle: string } }): ReactNode {
  const host = handleHost(actor.handle);
  return (
    <span className="pb-name">
      <bdi className="pb-name__own">{actorName(actor)}</bdi>
      {host && (
        <>
          {' '}
          <bdi className="pb-name__host" dir="ltr">
            {`(${neutraliseBidi(host)})`}
          </bdi>
        </>
      )}
    </span>
  );
}

/**
 * The handle with its host dimmed: !news@lemmy.world. The whole handle is left to right and
 * isolated from the text around it; the prefixed name and the host are separate left-to-right
 * isolated runs (a name is one word, so a right-to-left one still reads right), so nothing in the
 * name can move the host. The host is what follows the last @.
 */
export function Handle({ prefix, handle }: { prefix: '!' | '@'; handle: string }): ReactNode {
  const at = handle.lastIndexOf('@');
  return (
    <span className="pb-handle" dir="ltr">
      <bdi className="pb-handle__name" dir="ltr">
        {prefix + neutraliseBidi(at < 0 ? handle : handle.slice(0, at))}
      </bdi>
      {at >= 0 && (
        <bdi className="pb-handle__host" dir="ltr">
          {neutraliseBidi(handle.slice(at))}
        </bdi>
      )}
    </span>
  );
}
