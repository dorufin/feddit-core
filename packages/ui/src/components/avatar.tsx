export { Avatar } from '@muxui/react';
export type { AvatarSize, AvatarRootProps, AvatarImageProps, AvatarFallbackProps } from '@muxui/react';

/**
 * The text an avatar without a picture takes its colour from (Mux's `colorKey`): the same for one person or community
 * wherever they are drawn. `handle` is as the rows show it, `juno` for a local one and `solveig@fjordnet.example` for a
 * remote one, so an address that names this site too must drop the host first, or the one community would have two colours.
 */
export const avatarKey = (prefix: '@' | '!', handle: string) => `${prefix}${handle}`.toLowerCase();
