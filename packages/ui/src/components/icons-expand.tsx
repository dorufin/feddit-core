import { Maximize2, Minimize2, type LucideProps } from 'lucide-react';

// The glyphs of Compact's expand toggle (post-row.tsx): open a post's picture or text in its row, and close it
// again. Re-exported from icons.tsx as one group, drawn as its icons are.

type IconProps = Omit<LucideProps, 'ref'>;

export const ExpandIcon = (props: IconProps) => <Maximize2 size="1em" focusable="false" {...props} />;
export const CollapseIcon = (props: IconProps) => <Minimize2 size="1em" focusable="false" {...props} />;
