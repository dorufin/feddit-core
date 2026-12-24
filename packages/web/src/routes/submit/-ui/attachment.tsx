import { Button } from '@feddit-core/ui/components/button';
import { FileTrigger } from '@feddit-core/ui/components/file-trigger';
import { IconButton } from '@feddit-core/ui/components/icon-button';
import { CloseIcon, ExternalLinkIcon, ImageIcon, Trash2Icon } from '@feddit-core/ui/components/icons';
import { Image } from '@feddit-core/ui/components/image';
import { Input } from '@feddit-core/ui/components/input';
import { ProgressBar } from '@feddit-core/ui/components/progress-bar';
import type { ReactNode, Ref } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { LinkCardFrame } from '../../post/-ui/link-card.tsx';
import { domainOf, wholeAddress } from '../-fields.ts';
import { pictureTypes } from './pasted.ts';

// What a post has beside its words, one of either: a link, as the card its post will show, or a picture in the same
// frame. The two buttons in the tools do by hand what pasting and dropping do (composer.tsx).

function Remove({ what, onRemove }: { what: 'link' | 'picture'; onRemove: () => void }) {
  const { t } = useTranslate();
  return (
    <IconButton aria-label={t('composer', `${what}.remove`)} size="sm" variant="danger-ghost" onActivate={onRemove}>
      <Trash2Icon />
    </IconButton>
  );
}

/** The attached link. An edited post's link is taken off to give it another. `alt` is a cross-posted picture's alt text. */
export function LinkAttached({
  url,
  picture,
  loading,
  alt,
  onRemove,
}: {
  url: string;
  picture: string | null;
  loading: boolean;
  alt?: { value: string; error: ReactNode; onChange: (alt: string) => void } | undefined;
  onRemove: () => void;
}) {
  const { t } = useTranslate();
  return (
    <div className="cmp__attached" aria-busy={loading}>
      <LinkCardFrame url={url} domain={domainOf(url)} thumbnail={picture} action={<Remove what="link" onRemove={onRemove} />} />
      {alt && (
        <Input.Root value={alt.value} onChange={alt.onChange} invalid={Boolean(alt.error)}>
          <Input.Label>{t('composer', 'alt.label')}</Input.Label>
          <Input.Input placeholder={t('composer', 'alt.placeholder')} data-field="alt" />
          {alt.error && <Input.Error role="alert">{alt.error}</Input.Error>}
        </Input.Root>
      )}
    </div>
  );
}

/** Where an address is typed: it becomes the card with Enter, by pasting it whole, or by going on to the words. */
export function LinkField({
  value,
  error,
  onChange,
  onAttach,
  onWrong,
  onCancel,
}: {
  value: string;
  error: ReactNode;
  onChange: (text: string) => void;
  onAttach: (url: string) => void;
  /** Enter on something that is no whole address. */
  onWrong: () => void;
  /** Left out for an edit, whose post keeps a link. */
  onCancel: (() => void) | undefined;
}) {
  const { t } = useTranslate();
  const take = (text: string) => {
    const url = wholeAddress(text);
    if (url !== null) onAttach(url);
    return url !== null;
  };
  return (
    <div className="cmp__linking">
      <Input.Root value={value} onChange={onChange} invalid={Boolean(error)}>
        <Input.Label>{t('composer', 'link.label')}</Input.Label>
        <Input.Input
          type="url"
          autoFocus
          placeholder="https://"
          data-field="url"
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            // Never the whole form's Enter: the address is attached, or told what is wrong with it.
            event.preventDefault();
            if (!take(value)) onWrong();
          }}
          onPaste={(event) => {
            if (value === '' && take(event.clipboardData.getData('text/plain'))) event.preventDefault();
          }}
          // Only on to the words: on the way to a button, the card would move the button from under the press.
          onBlur={(event) => event.relatedTarget instanceof HTMLTextAreaElement && take(value)}
        />
        {error && <Input.Error role="alert">{error}</Input.Error>}
      </Input.Root>
      {onCancel && (
        <IconButton aria-label={t('composer', 'link.cancel')} size="sm" variant="ghost" onActivate={onCancel}>
          <CloseIcon />
        </IconButton>
      )}
    </div>
  );
}

/** The attached picture, with its alt text. `onRemove` is left out for an edit, whose picture and alt text stay. */
export function PictureAttached({
  src,
  alt,
  altError,
  error,
  progress = null,
  onAlt,
  onRemove,
}: {
  src: string;
  alt: string;
  altError?: ReactNode;
  /** What the server found wrong with the picture. */
  error?: ReactNode;
  /** Percent of the post sent, while it is sending. */
  progress?: number | null;
  onAlt?: (alt: string) => void;
  onRemove?: () => void;
}) {
  const { t } = useTranslate();
  return (
    <div className="cmp__picture">
      <Image src={src} alt={alt || t('composer', 'picture.shown')} className="cmp__picture-image" />
      {onAlt && onRemove && (
        <div className="post-link__bar">
          <Input.Root className="post-link__text" value={alt} onChange={onAlt} invalid={Boolean(altError)}>
            <Input.Label>{t('composer', 'alt.label')}</Input.Label>
            <Input.Input placeholder={t('composer', 'alt.placeholder')} data-field="alt" />
            {altError && <Input.Error role="alert">{altError}</Input.Error>}
          </Input.Root>
          <Remove what="picture" onRemove={onRemove} />
        </div>
      )}
      {error && <div className="cmp__picture-said">{error}</div>}
      {progress !== null && <ProgressBar className="cmp__picture-said" label={t('composer', 'picture.sending')} value={progress} />}
    </div>
  );
}

/** Link and Image. Off while the post has either: it takes one. On a phone their names give way to their icons. */
export function AttachButtons({
  taken,
  linking,
  uploads,
  disabled,
  onLink,
  onPicture,
  ref,
}: {
  taken: boolean;
  linking: boolean;
  uploads: boolean;
  disabled: boolean;
  onLink: () => void;
  onPicture: (files: File[]) => void;
  /** The first of them: where focus goes when what was attached is taken off. */
  ref?: Ref<HTMLButtonElement>;
}) {
  const { t } = useTranslate();
  return (
    <div className="cmp__attach" role="group" aria-label={t('composer', 'attach')}>
      <Button
        ref={ref}
        variant="ghost"
        size="sm"
        icon={<ExternalLinkIcon />}
        iconOnly="narrow"
        disabled={disabled || taken || linking}
        onActivate={onLink}
      >
        {t('composer', 'attach.link')}
      </Button>
      <FileTrigger acceptedFileTypes={pictureTypes} onSelect={(files) => files && onPicture([...files])}>
        <Button variant="ghost" size="sm" icon={<ImageIcon />} iconOnly="narrow" disabled={disabled || taken || linking || !uploads}>
          {t('composer', 'attach.picture')}
        </Button>
      </FileTrigger>
    </div>
  );
}
