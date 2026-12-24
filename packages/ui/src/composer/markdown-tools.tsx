import type { ReactNode } from 'react';
import { IconButton } from '../components/icon-button.tsx';
import {
  BoldIcon,
  BulletListIcon,
  CodeIcon,
  HeadingIcon,
  ItalicIcon,
  LinkIcon,
  NumberedListIcon,
  QuoteIcon,
  SpoilerIcon,
  StrikethroughIcon,
} from '../components/icons.tsx';
import { ToggleButton, ToggleButtonGroup } from '../components/toggle-button-group.tsx';
import { Toolbar } from '../components/toolbar.tsx';
import { Tooltip } from '../components/tooltip.tsx';
import { bulletList, code, heading, link, numberedList, quote, wrap, type Insert } from './insert.ts';
import type { MarkdownEditorLabels } from './markdown-field.tsx';

export interface MarkdownToolsProps {
  labels: MarkdownEditorLabels;
  insertSpoiler: Insert;
  view: 'write' | 'preview';
  onView: (view: 'write' | 'preview') => void;
  /** Runs an edit on the text at its selection. */
  apply: (insert: Insert) => void;
  disabled: boolean;
  /** The text takes no edit just now (it is being sent): the buttons are off, and it can still be previewed. */
  readOnly: boolean;
  /** The comment box's row: the buttons first, without a heading's, and kept (off) in Preview so the row holds still. */
  compact: boolean;
}

type BarProps = Omit<MarkdownToolsProps, 'onView' | 'compact'> & { heading: boolean; plain: boolean; className?: string };

/** The formatting buttons. In Preview they are off. */
export function MarkdownBar({ labels, insertSpoiler, view, apply, disabled, readOnly, heading: withHeading, plain, className }: BarProps) {
  const actions: { label: string; icon: ReactNode; shortcut?: string; insert: Insert }[] = [
    { label: labels.bold, icon: <BoldIcon />, shortcut: 'Ctrl+B', insert: wrap('**') },
    { label: labels.italic, icon: <ItalicIcon />, shortcut: 'Ctrl+I', insert: wrap('*') },
    { label: labels.strikethrough, icon: <StrikethroughIcon />, insert: wrap('~~') },
    ...(withHeading ? [{ label: labels.heading, icon: <HeadingIcon />, insert: heading }] : []),
    { label: labels.link, icon: <LinkIcon />, shortcut: 'Ctrl+K', insert: link({ text: labels.linkText, url: labels.linkUrl }) },
    { label: labels.quote, icon: <QuoteIcon />, insert: quote },
    { label: labels.code, icon: <CodeIcon />, insert: code },
    { label: labels.bulletList, icon: <BulletListIcon />, insert: bulletList },
    { label: labels.numberedList, icon: <NumberedListIcon />, insert: numberedList },
    { label: labels.spoiler, icon: <SpoilerIcon />, insert: insertSpoiler },
  ];
  return (
    <Toolbar aria-label={labels.toolbar} variant={plain ? 'plain' : 'contained'} className={className}>
      {actions.map(({ label: name, icon, shortcut, insert }) => (
        <Tooltip
          key={name}
          content={shortcut ? `${name} (${shortcut})` : name}
          trigger={
            <IconButton aria-label={name} size="sm" disabled={disabled || readOnly || view === 'preview'} onActivate={() => apply(insert)}>
              {icon}
            </IconButton>
          }
        />
      ))}
    </Toolbar>
  );
}

/** The Write and Preview pair. */
export function MarkdownViews({ labels, view, onView, disabled }: Pick<MarkdownToolsProps, 'labels' | 'view' | 'onView' | 'disabled'>) {
  return (
    <ToggleButtonGroup
      aria-label={labels.view}
      selectionMode="single"
      disallowEmptySelection
      size="sm"
      selectedIds={[view]}
      onSelectionChange={([next]) => (next === 'write' || next === 'preview') && onView(next)}
      disabled={disabled}
    >
      <ToggleButton id="write">{labels.write}</ToggleButton>
      <ToggleButton id="preview">{labels.preview}</ToggleButton>
    </ToggleButtonGroup>
  );
}

/** The Markdown editor's buttons and its Write and Preview pair. Its own module, so the comment box can load it as it opens. */
export function MarkdownTools({ onView, compact, ...bar }: MarkdownToolsProps) {
  const { labels, view, disabled } = bar;
  const views = <MarkdownViews labels={labels} view={view} onView={onView} disabled={disabled} />;
  const buttons = (compact || view === 'write') && <MarkdownBar {...bar} heading={!compact} plain={compact} className="pb-md__bar" />;
  return compact ? (
    <>
      {buttons}
      {views}
    </>
  ) : (
    <>
      {views}
      {buttons}
    </>
  );
}
