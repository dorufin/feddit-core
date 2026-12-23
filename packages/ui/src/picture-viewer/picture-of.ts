/** The picture of what opens it: a link around it, or the picture itself. */
export const pictureOf = (from: HTMLElement) => (from instanceof HTMLImageElement ? from : from.querySelector('img'));
