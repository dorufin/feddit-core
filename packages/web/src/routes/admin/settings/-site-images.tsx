import { siteImagePath, siteImageSlots, type SiteImage, type SiteImages, type SiteImageSlot } from '@feddit-core/schema/site-images';
import { BrandLockup } from '@feddit-core/ui/brand/brand';
import fedditIcon from '@feddit-core/ui/brand/feddit/icon.svg?url&no-inline';
import { Button } from '@feddit-core/ui/components/button';
import { FileTrigger } from '@feddit-core/ui/components/file-trigger';
import { CloseIcon, MenuIcon, SearchIcon } from '@feddit-core/ui/components/icons';
import { Image } from '@feddit-core/ui/components/image';
import { Input } from '@feddit-core/ui/components/input';
import { Text } from '@feddit-core/ui/components/text';
import { useToast } from '@feddit-core/ui/components/toast';
import { rootThemeAttributes } from '@feddit-core/ui/theme/root';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { servedBrandPack } from '../../../shell/brand-head.ts';
import { PageSection } from '../../../shell/page-section.tsx';
import { focusSoon, postFields } from '../../c/-ui/removal-post.ts';
import { isSiteImageRefusal, refusalKey, refusedUnsent, typesFor } from './-site-image-words.ts';

// "Logo and favicon" on /admin/settings: the site's own logo, one for dark mode and a favicon, each used as soon as it is
// uploaded. The section stands in the Save form but is no part of it: hydrated, a chosen file goes by fetch to
// images/$slot.ts; with scripts off its controls post the forms that stand outside (SiteImageForms), which they name by
// their `form` attribute, since a form cannot hold another.

const root = getRouteApi('__root__');
const fallback = servedBrandPack('feddit');
type Scheme = 'light' | 'dark';

const address = (slot: SiteImageSlot) => `/admin/settings/images/${slot}`;
const formId = (slot: SiteImageSlot) => `image-form-${slot}`;

/** The forms the controls post with scripts off. Drawn outside the Save form. */
export const SiteImageForms = () =>
  siteImageSlots.map((slot) => (
    <form key={slot} id={formId(slot)} method="post" action={address(slot)} encType="multipart/form-data" hidden />
  ));

export function SiteImagesSection({
  images,
  saved,
  refused,
}: {
  images: SiteImages;
  /** The slot the last plain post changed. */
  saved: string | undefined;
  /** What the server refused of it. */
  refused: { slot: string; reason: string } | '' | undefined;
}) {
  const { t } = useTranslate();
  return (
    <PageSection id="images" title={t('admin', 'settings.images')} hint={t('admin', 'settings.images.hint')}>
      <div className="adm-images">
        {siteImageSlots.map((slot) => (
          <Field
            key={slot}
            slot={slot}
            images={images}
            saved={saved === slot}
            refused={refused && refused.slot === slot ? refused.reason : undefined}
          />
        ))}
      </div>
    </PageSection>
  );
}

/** One picture: what it looks like in place, what the slot takes or why a file was refused, and its buttons. */
function Field({ slot, images, saved, refused }: { slot: SiteImageSlot; images: SiteImages; saved: boolean; refused: string | undefined }) {
  const { t } = useTranslate();
  const router = useRouter();
  const toast = useToast();
  const image = images[slot];
  const [pending, setPending] = useState<'set' | 'remove' | null>(null);
  /** What the last try came to; `attempt` draws the message anew, so the same refusal twice is read out twice. */
  const [said, setSaid] = useState<{ refused?: string | undefined; saved?: boolean; attempt: number }>({ refused, saved, attempt: 0 });
  const refuse = (reason: string) => setSaid(({ attempt }) => ({ refused: reason, attempt: attempt + 1 }));
  const [id, verb] = [`image-${slot}`, image ? 'replace' : 'upload'] as const;

  async function send(intent: 'set' | 'remove', picture?: File) {
    setSaid(({ attempt }) => ({ attempt }));
    const unsent = picture && refusedUnsent(slot, picture);
    if (unsent) return refuse(unsent);
    setPending(intent);
    const body = new FormData();
    body.set('intent', intent);
    if (picture) body.set('picture', picture);
    const answer = await postFields(address(slot), body);
    // The page, the header and the tab all follow. So does a refusal that is not about the picture: the page says why
    // this person may not change the settings any more, or asks them to sign in.
    if (answer.ok || !isSiteImageRefusal(answer.error)) await router.invalidate();
    setPending(null);
    if (!answer.ok) return refuse(answer.error);
    toast.add(t('admin', `settings.images.${intent === 'set' ? 'saved' : 'removed'}.${slot}`), { variant: 'success' });
    // Remove is gone with the picture.
    if (intent === 'remove') focusSoon(`#${id}-choose`);
  }

  const missing =
    slot === 'favicon'
      ? 'settings.images.favicon.default'
      : slot === 'logo_dark' && images.logo
        ? 'settings.images.logo_dark.light'
        : 'settings.images.logo.default';
  return (
    <div className="adm-image" id={id} role="group" aria-labelledby={`${id}-label`}>
      <Text variant="label" size="md" id={`${id}-label`}>
        {t('admin', `settings.images.${slot}`)}
      </Text>
      {slot === 'favicon' ? (
        <div className="adm-grounds">
          <IconGround scheme="light" images={images} />
          <IconGround scheme="dark" images={images} />
        </div>
      ) : (
        <LogoGround scheme={slot === 'logo' ? 'light' : 'dark'} images={images} />
      )}
      <div className="adm-image__words" id={`${id}-words`}>
        {said.refused ? (
          <Text as="p" size="sm" role="alert" key={said.attempt} className="adm-image__error">
            {t('admin', refusalKey(said.refused))}
          </Text>
        ) : (
          !image && (
            <Text as="p" size="sm">
              {t('admin', missing)}
            </Text>
          )
        )}
        {said.saved && (
          <Text as="p" size="sm" role="status">
            {t('admin', `settings.images.${image ? 'saved' : 'removed'}.${slot}`)}
          </Text>
        )}
        <Text as="p" size="sm" color="muted">
          {t('admin', slot === 'favicon' ? 'settings.images.favicon.format' : 'settings.images.logo.format')}
        </Text>
      </div>
      <div className="adm-needs-script">
        <div className="adm-image__buttons">
          <FileTrigger acceptedFileTypes={typesFor(slot)} onSelect={([file]) => file && void send('set', file)}>
            <Button
              id={`${id}-choose`}
              variant="neutral"
              size="sm"
              pending={pending === 'set'}
              disabled={pending === 'remove'}
              aria-label={t('admin', `settings.images.${verb}.${slot}`)}
              aria-describedby={`${id}-words`}
            >
              {t('admin', `settings.images.${verb}`)}
            </Button>
          </FileTrigger>
          {image && pending !== 'set' && (
            <Button
              variant="danger-ghost"
              size="sm"
              pending={pending === 'remove'}
              aria-label={t('admin', `settings.images.remove.${slot}`)}
              onActivate={() => void send('remove')}
            >
              {t('admin', 'settings.images.remove')}
            </Button>
          )}
        </div>
      </div>
      <div className="adm-no-script">
        <div className="adm-image__buttons">
          <Input.Input
            type="file"
            name="picture"
            form={formId(slot)}
            required
            accept={typesFor(slot).join()}
            className="adm-image__file"
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-words`}
          />
          <Button type="submit" form={formId(slot)} variant="neutral" size="sm" aria-label={t('admin', `settings.images.${verb}.${slot}`)}>
            {t('admin', `settings.images.${verb}`)}
          </Button>
          {image && (
            <Button
              type="submit"
              form={formId(slot)}
              name="intent"
              value="remove"
              formNoValidate
              variant="danger-ghost"
              size="sm"
              aria-label={t('admin', `settings.images.remove.${slot}`)}
            >
              {t('admin', 'settings.images.remove')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The logo a scheme's header shows: its own, else the light one, else none (Feddit's stands in). */
const logoIn = (scheme: Scheme, images: SiteImages) => (scheme === 'dark' ? images.logo_dark : null) ?? images.logo;

/** A piece of the site in one scheme, on the page's own theme. A picture only: the words beside it say what it shows. */
function Ground({ scheme, logo = false, children }: { scheme: Scheme; logo?: boolean; children: ReactNode }) {
  const { shell } = root.useLoaderData();
  return (
    <div className={logo ? 'adm-ground adm-ground--logo' : 'adm-ground'} {...rootThemeAttributes(scheme, shell.brand)} aria-hidden="true">
      {children}
    </div>
  );
}

const Picture = ({ image, className }: { image: SiteImage; className: string }) => (
  <Image className={className} fit="contain" src={siteImagePath(image.hash)} width={image.width} height={image.height} alt="" />
);

function LogoGround({ scheme, images }: { scheme: Scheme; images: SiteImages }) {
  const { shell } = root.useLoaderData();
  const logo = logoIn(scheme, images);
  return (
    <Ground scheme={scheme} logo>
      {logo ? (
        <Picture image={logo} className="adm-ground__logo" />
      ) : (
        fallback && <BrandLockup pack={fallback} siteName={shell.siteName} withText />
      )}
    </Ground>
  );
}

/** Where a favicon stands: a browser's tab, and the phone's top bar, which shows the site's name where there is a logo but no favicon. */
function IconGround({ scheme, images }: { scheme: Scheme; images: SiteImages }) {
  const { shell } = root.useLoaderData();
  const { favicon } = images;
  return (
    <Ground scheme={scheme}>
      <div className="adm-tabs">
        <div className="adm-tab">
          {favicon ? (
            <Picture image={favicon} className="adm-tab__icon" />
          ) : (
            <Image className="adm-tab__icon" src={fedditIcon} width={16} height={16} alt="" />
          )}
          <Text size="sm" truncate>
            {shell.siteName}
          </Text>
          <CloseIcon />
        </div>
      </div>
      <div className="adm-phone-bar">
        <span className="adm-phone-bar__start">
          {favicon ? (
            <Picture image={favicon} className="adm-phone-bar__icon" />
          ) : logoIn(scheme, images) ? (
            <Text variant="title" size="sm" truncate>
              {shell.siteName}
            </Text>
          ) : (
            fallback && <BrandLockup pack={fallback} siteName={shell.siteName} withText={false} />
          )}
          <SearchIcon />
        </span>
        <MenuIcon />
      </div>
    </Ground>
  );
}
