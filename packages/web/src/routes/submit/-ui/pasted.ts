import { wholeAddress } from '../-fields.ts';

/** The pictures a post takes, as the server does (core media/sniff.ts). */
export const pictureTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export type Found = { kind: 'link'; url: string } | { kind: 'picture'; file: File } | { kind: 'unsupported' };

/** The first picture among files, or that there were only others. */
export function pictureAmong(files: Iterable<File>): Found | null {
  const all = [...files];
  const file = all.find(({ type }) => pictureTypes.includes(type));
  return file ? { kind: 'picture', file } : all.length > 0 ? { kind: 'unsupported' } : null;
}

/**
 * What a paste turns into something attached: one whole web address, or a picture. Null for everything else, which is
 * text and stays where it was pasted. Text that comes with a picture of itself (cells of a spreadsheet) is text.
 */
export function pastedIn(data: Pick<DataTransfer, 'getData' | 'files'>): Found | null {
  const text = data.getData('text/plain');
  if (text.trim() === '') return pictureAmong(data.files);
  const url = wholeAddress(text);
  return url === null ? null : { kind: 'link', url };
}
