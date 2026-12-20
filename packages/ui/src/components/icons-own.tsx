import { Pencil, Trash2, type LucideProps } from 'lucide-react';

// Glyphs for the author's own Edit and Delete in a post's More menu (post-menu.tsx), re-exported from icons.tsx as one group, drawn as its icons are.

type IconProps = Omit<LucideProps, 'ref'>;

export const PencilIcon = (props: IconProps) => <Pencil size="1em" focusable="false" {...props} />;
export const Trash2Icon = (props: IconProps) => <Trash2 size="1em" focusable="false" {...props} />;
