import type { CleanImage } from './types.ts';

// What a cleaned image's kept container fields say. Only for the output of cleanImage (clean.ts), whose structure is known good.

/** Whether the image is an animation: an APNG (an acTL chunk), an animated WebP (the VP8X flag), or any GIF, which are not told apart. */
export function isAnimated({ mimeType, bytes }: CleanImage): boolean {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mimeType === 'image/gif') return true;
  if (mimeType === 'image/webp') return buffer.toString('latin1', 12, 16) === 'VP8X' && (buffer.readUInt8(20) & 0x02) !== 0;
  if (mimeType !== 'image/png') return false;
  for (let at = 8; at + 12 <= buffer.length; at += 12 + buffer.readUInt32BE(at)) {
    if (buffer.toString('latin1', at + 4, at + 8) === 'acTL') return true;
  }
  return false;
}

/** The size a browser shows the image at: a JPEG whose Exif orientation (5 to 8) turns it on its side has its width and height swapped. */
export function shownSize({ mimeType, bytes, width, height }: CleanImage): { width: number; height: number } {
  // The cleaner writes the orientation, when there is one, as a fixed 34-byte Exif segment right after the start marker.
  const turned = mimeType === 'image/jpeg' && bytes[3] === 0xe1 && (bytes[31] ?? 0) >= 5;
  return turned ? { width: height, height: width } : { width, height };
}
