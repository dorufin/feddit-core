import { Layers, LayersPlus, type LucideProps } from 'lucide-react';

// Cross-posts: where else a post's link is discussed, and Cross-post in a Share menu; re-exported from icons.tsx as one
// group, drawn as its icons are.

type IconProps = Omit<LucideProps, 'ref'>;

export const LayersIcon = (props: IconProps) => <Layers size="1em" focusable="false" {...props} />;
export const LayersPlusIcon = (props: IconProps) => <LayersPlus size="1em" focusable="false" {...props} />;
