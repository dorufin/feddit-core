import type { ReactNode } from 'react';
import { Text } from '../components/text.tsx';
import type { Density } from '../components/post-row.tsx';
import { SkelBlock, SkelCircle, SkelField, SkelLine, SkelPill, type Width } from './shape.tsx';

/**
 * The loading layouts each screen reserves, drawn in the real components' own layout classes
 * (PostRow's, RailPanel's) so content replaces them without a shift. The shapes are hidden from
 * assistive technology; `label` ("Loading posts") is the one thing announced, as a status.
 */
function Group({ label, className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <div className={['pb-skeleton', className].filter(Boolean).join(' ')} data-skeleton="">
      {label && (
        <Text role="status" className="pb-sr">
          {label}
        </Text>
      )}
      <div aria-hidden="true" className="pb-skeleton__shapes">
        {children}
      </div>
    </div>
  );
}

function Actions() {
  return (
    <div className="pb-post__actions">
      <SkelPill size="lg" />
      <SkelPill />
    </div>
  );
}

function Meta() {
  return (
    <div className="pb-post__meta">
      <SkelLine kind="meta" width={40} />
    </div>
  );
}

type Row = 'text' | 'link' | 'image';
const cardRows: readonly Row[] = ['image', 'link', 'text', 'image'];
const compactWidths: readonly Width[] = [90, 60, 80, 70, 90, 50, 80, 60];

/** A feed's rows in the viewer's density: Card (pictures, link lines, excerpts), Compact (a tile and a title line). */
export function FeedSkeleton({ density, label }: { density: Density; label?: string }) {
  return (
    <Group label={label}>
      {density === 'card' &&
        cardRows.map((row, index) => (
          <div key={index} className="pb-post" data-density="card">
            <Meta />
            <div className="pb-post__body">
              <div className="pb-skel__lines pb-skel__title">
                <SkelLine kind="title" />
                {row !== 'text' && <SkelLine kind="title" width={60} />}
              </div>
              {row === 'text' && (
                <div className="pb-skel__lines">
                  <SkelLine kind="excerpt" />
                  <SkelLine kind="excerpt" />
                  <SkelLine kind="excerpt" width={70} />
                </div>
              )}
              {row === 'link' && <SkelLine kind="meta" width={30} />}
              {row === 'link' && (
                <div className="pb-post__aside">
                  <SkelBlock ratio="wide" />
                </div>
              )}
              {row === 'image' && (
                <div className="pb-post__media">
                  <SkelBlock ratio="wide" />
                </div>
              )}
            </div>
            <Actions />
          </div>
        ))}
      {density === 'compact' &&
        compactWidths.map((width, index) => (
          <div key={index} className="pb-post" data-density="compact">
            <div className="pb-post__tile">
              <SkelBlock ratio="thumb" />
            </div>
            <Meta />
            <div className="pb-post__body">
              <SkelLine kind="label" width={width} />
            </div>
            <Actions />
          </div>
        ))}
    </Group>
  );
}

/** Comment rows in the viewer's density (CommentRow's layout), for a list of a person's comments. */
export function CommentRowsSkeleton({ density, label }: { density: Density; label?: string }) {
  return (
    <Group label={label}>
      {compactWidths.map((width, index) => (
        <div key={index} className="pb-post pb-said" data-density={density}>
          {density === 'compact' && (
            <div className="pb-post__tile">
              <SkelBlock ratio="thumb" />
            </div>
          )}
          <Meta />
          <div className="pb-post__body">
            <Meta />
            <div className="pb-skel__lines">
              <SkelLine kind={density === 'compact' ? 'excerpt' : 'body'} />
              <SkelLine kind={density === 'compact' ? 'excerpt' : 'body'} width={width} />
            </div>
          </div>
          <Actions />
        </div>
      ))}
    </Group>
  );
}

/** The head of a person's page: their picture, name and handle, then the tabs' row. Its page's list says what is loading. */
export function PersonSkeleton() {
  return (
    <Group className="pb-skeleton--person">
      <div className="pb-skel__row">
        <SkelCircle width="var(--prof-avatar)" />
        <div className="pb-skel__lines">
          <SkelLine kind="heading" width={40} />
          <SkelLine kind="excerpt" width={30} />
        </div>
      </div>
      <div className="pb-skel__tabs" />
    </Group>
  );
}

/** The head of a community's page: its picture, name and handle, the way to post, then the row its list starts with. */
export function CommunityHeadSkeleton() {
  return (
    <Group className="pb-skeleton--community">
      <div className="pb-skel__row">
        <SkelCircle size="lg" />
        <div className="pb-skel__lines">
          <SkelLine kind="heading" width={40} />
          <SkelLine kind="excerpt" width={30} />
        </div>
      </div>
      <SkelField />
      <div className="pb-skel__tabs" />
    </Group>
  );
}

/** The rail's blocks: what the place is (a heading, two lines, a fact), then a list of communities. */
export function RailSkeleton({ label }: { label?: string }) {
  return (
    <Group label={label} className="pb-skeleton--rail">
      <div className="pb-panel">
        <SkelLine kind="label" width={40} />
        <div className="pb-skel__lines">
          <SkelLine kind="meta" />
          <SkelLine kind="meta" width={60} />
        </div>
        <SkelLine kind="meta" width={50} />
      </div>
      <div className="pb-panel">
        <SkelLine kind="label" width={50} />
        {([50, 60, 40, 50] as const).map((width, index) => (
          <div key={index} className="pb-skel__row">
            <SkelCircle />
            <div className="pb-skel__lines">
              <SkelLine kind="label" width={width} />
              <SkelLine kind="meta" width={70} />
            </div>
            <SkelPill size="sm" />
          </div>
        ))}
      </div>
    </Group>
  );
}

/** A post page: the post (meta, title, body, actions), then the first comments. */
export function ThreadSkeleton({ label }: { label?: string }) {
  return (
    <Group label={label} className="pb-skeleton--thread">
      <div className="pb-skel__post">
        <Meta />
        <div className="pb-skel__lines">
          <SkelLine kind="heading" />
          <SkelLine kind="heading" width={40} />
        </div>
        <div className="pb-skel__lines">
          <SkelLine />
          <SkelLine />
          <SkelLine />
          <SkelLine width={60} />
        </div>
        <Actions />
      </div>
      {([3, 2, 2] as const).map((lines, index) => (
        <div key={index} className="pb-skel__row pb-skel__comment">
          <SkelCircle size="sm" />
          <div className="pb-skel__lines">
            <SkelLine kind="meta" width={30} />
            {Array.from({ length: lines }, (_, line) => (
              <SkelLine key={line} width={line === lines - 1 ? 60 : 100} />
            ))}
          </div>
        </div>
      ))}
    </Group>
  );
}

/** The inbox's first group: its day heading and notice rows. */
export function InboxSkeleton({ label }: { label?: string }) {
  return (
    <Group label={label} className="pb-skeleton--inbox">
      <SkelLine kind="label" width={20} />
      {([70, 50, 80, 60] as const).map((width, index) => (
        <div key={index} className="pb-skel__row">
          <SkelCircle />
          <div className="pb-skel__lines">
            <SkelLine kind="label" width={width} />
            <SkelLine kind="meta" width={90} />
          </div>
        </div>
      ))}
    </Group>
  );
}

/** A page of text (a site or legal page): its title, then paragraphs. */
export function PageSkeleton({ label }: { label?: string }) {
  return (
    <Group label={label} className="pb-skeleton--page">
      <SkelLine kind="title" width={50} />
      {([4, 3, 4] as const).map((lines, index) => (
        <div key={index} className="pb-skel__lines">
          {Array.from({ length: lines }, (_, line) => (
            <SkelLine key={line} width={line === lines - 1 ? 70 : 100} />
          ))}
        </div>
      ))}
    </Group>
  );
}

/** A list or a staff table: rows of a name and a line of details, a hairline between them. */
export function ListSkeleton({ label, rows = 6 }: { label?: string; rows?: number }) {
  const widths: readonly Width[] = [60, 40, 70, 50, 60, 30];
  return (
    <Group label={label} className="pb-skeleton--list">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="pb-skel__lines pb-skel__item">
          <SkelLine kind="label" width={widths[index % widths.length]} />
          <SkelLine kind="meta" width={90} />
        </div>
      ))}
    </Group>
  );
}

/** A form (a settings page): fields, each a label over its control, then the form's button. */
export function FormSkeleton({ label, fields = 4 }: { label?: string; fields?: number }) {
  const widths: readonly Width[] = [20, 30, 20, 40];
  return (
    <Group label={label} className="pb-skeleton--form">
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} className="pb-skel__lines pb-skel__field">
          <SkelLine kind="label" width={widths[index % widths.length]} />
          <SkelField />
        </div>
      ))}
      <SkelPill size="lg" />
    </Group>
  );
}
