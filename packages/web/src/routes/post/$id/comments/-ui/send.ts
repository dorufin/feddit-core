import { type } from 'arktype';
import { asCommentError, type CommentError } from './errors.ts';

const Answer = type({ 'ok?': 'boolean', 'id?': 'string', 'error?': 'string' });

/** Posts a comment form's fields to its endpoint as the form does, read as JSON: the comment's id when it is done, else why not. */
export async function sendComment(
  address: string,
  fields: Record<string, string>,
): Promise<{ id: string | null } | { error: CommentError }> {
  try {
    const response = await fetch(address, {
      method: 'POST',
      body: new URLSearchParams(fields),
      headers: { accept: 'application/json' },
    });
    const answer = Answer(await response.json());
    if (answer instanceof type.errors) return { error: 'generic' };
    return answer.ok ? { id: answer.id ?? null } : { error: asCommentError(answer.error) ?? 'generic' };
  } catch {
    return { error: 'network' };
  }
}
