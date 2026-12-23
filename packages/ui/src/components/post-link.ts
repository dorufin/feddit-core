/**
 * What a link post's own link has wherever it is shown (a row's domain and thumbnail, the card on its page): a new tab,
 * except for an address on this site, whose plain press stays in the tab. The web app tells by the mark, as it knows
 * the page's own address only in the browser (shell/client-links.ts).
 */
export const postLink = { target: '_blank', rel: 'noopener noreferrer nofollow ugc', 'data-post-link': '' } as const;
