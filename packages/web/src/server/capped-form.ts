export type CappedForm = { ok: true; form: FormData } | { ok: false; reason: 'too_large' | 'invalid' };

/**
 * A posted form that may carry a file, read in pieces and dropped at `limit` bytes, whatever its content-length says, so
 * nobody can make the server buffer more. `invalid` is a body that is no form at all.
 */
export async function readCappedForm(request: Request, limit: number): Promise<CappedForm> {
  if (Number(request.headers.get('content-length')) > limit) return { ok: false, reason: 'too_large' };
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return { ok: false, reason: 'too_large' };
    }
    chunks.push(value);
  }
  try {
    const headers = { 'content-type': request.headers.get('content-type') ?? '' };
    return { ok: true, form: await new Response(Buffer.concat(chunks), { headers }).formData() };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}
