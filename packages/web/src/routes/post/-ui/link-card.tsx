import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { neutraliseBidi } from '@feddit-core/ui/components/handle';
import { ExternalLinkIcon } from '@feddit-core/ui/components/icons';
import { Image } from '@feddit-core/ui/components/image';
import { postLink } from '@feddit-core/ui/components/post-link.ts';
import { Text } from '@feddit-core/ui/components/text';
import type { ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';

interface Linked {
  url: string;
  domain: string | null;
  thumbnail: string | null;
}

const names = ({ url, domain }: Pick<Linked, 'url' | 'domain'>) => {
  const address = neutraliseBidi(url.replace(/^https?:\/\//, ''));
  return { address, host: domain ? neutraliseBidi(domain) : address };
};

/** A link's card: its picture over the domain and the address, with what can be done with it (`action`) at the bar's end (link-card.css). */
export function LinkCardFrame({ url, domain, thumbnail, action, className }: Linked & { action?: ReactNode; className?: string }) {
  const { address, host } = names({ url, domain });
  return (
    <div className={className ? `post-link ${className}` : 'post-link'}>
      {thumbnail && (
        <div className="post-link__picture">
          {/* Not lazy: it is in the first screen. Keyed, so the next post never shows this one's picture while its own loads. */}
          <Image key={thumbnail} src={thumbnail} alt="" className="post-link__image" />
        </div>
      )}
      <div className="post-link__bar">
        {/* Someone else's address: isolated and left to right, like a handle's host. */}
        <div className="post-link__text">
          <Text size="sm" variant="label" className="post-link__domain">
            <bdi dir="ltr">{host}</bdi>
          </Text>
          <Text size="xs" color="muted" className="post-link__url">
            <bdi dir="ltr">{address}</bdi>
          </Text>
        </div>
        {action}
      </div>
    </div>
  );
}

/** A link post's card. One link, Open, whose area is the whole card. */
export function LinkCard(link: Linked) {
  const { t } = useTranslate();
  return (
    <LinkCardFrame
      {...link}
      action={
        <ButtonLink
          href={link.url}
          variant="outline"
          size="sm"
          {...postLink}
          aria-label={t('posts', 'link.openLabel', { domain: names(link).host })}
        >
          {t('posts', 'link.open')}
          <ExternalLinkIcon />
          <span className="post-link__area" />
        </ButtonLink>
      }
    />
  );
}
