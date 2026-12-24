import { Checkbox } from '@feddit-core/ui/components/checkbox';
import { Input } from '@feddit-core/ui/components/input';
import { Link } from '@feddit-core/ui/components/link';
import { neutraliseBidi } from '@feddit-core/ui/components/handle';
import { SelectNative } from '@feddit-core/ui/components/select-native';
import { Text } from '@feddit-core/ui/components/text';
import type { ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { directoryPaths } from '../../../shell/paths.ts';
import type { AlreadyThere } from '../../-cross-posts/discussions.ts';
import type { PickerCommunity } from '../-types.ts';
import { pictureTypes } from './pasted.ts';

// Create post without scripts: plain form controls in the places of the ones that need them, in the server's page only.
// They show where the browser says scripting is off (submit.css) and are gone once the page has hydrated; a form sent
// before then posts what they hold: the community it started in, and nothing attached.

export function PlainCommunity({
  communities,
  truncated,
  value,
  already,
  error,
}: {
  communities: readonly PickerCommunity[];
  truncated: boolean;
  value: string | null;
  /** Which communities have the link the form came with. */
  already: AlreadyThere | null;
  error: ReactNode;
}) {
  const { t } = useTranslate();
  return (
    <div className="cmp-plain cmp-plain__community">
      <SelectNative
        name="community"
        label={t('composer', 'community.label')}
        defaultValue={value ?? ''}
        invalid={Boolean(error)}
        errorMessage={error}
        description={communities.length === 0 ? t('composer', 'community.empty') : undefined}
      >
        <option value="">{t('composer', 'community.choose')}</option>
        {communities.map(({ id, name, handle, closed }) => (
          // The one the form starts in can be sent even so: the server then says why it is refused.
          <option key={id} value={id} disabled={closed !== null && id !== value}>
            {neutraliseBidi(`${name} (!${handle})`, '')}
            {closed
              ? ` \u00b7 ${t('composer', `community.closed.${closed}`)}`
              : already?.posts[id] !== undefined && ` \u00b7 ${t('composer', 'already')}`}
          </option>
        ))}
      </SelectNative>
      {truncated && (
        <Text as="p" size="sm" color="muted" className="cmp__flat">
          {t('composer', 'community.truncated')} <Link href={directoryPaths.browse}>{t('composer', 'community.browse')}</Link>
        </Text>
      )}
    </div>
  );
}

function PlainField({
  label,
  name,
  type,
  value,
  description,
  error,
}: {
  label: string;
  name: string;
  type: 'url' | 'text' | 'file';
  value?: string;
  description?: string;
  error: ReactNode;
}) {
  return (
    <Input.Root defaultValue={value} invalid={Boolean(error)}>
      <Input.Label>{label}</Input.Label>
      <Input.Input name={name} type={type} {...(type === 'file' && { accept: pictureTypes.join(), className: 'cmp-plain__file' })} />
      {description && <Input.Description>{description}</Input.Description>}
      {error && <Input.Error role="alert">{error}</Input.Error>}
    </Input.Root>
  );
}

/** The link, or the picture and its alt text. An edit has the link alone, a picture's too, whose address stays as it is. */
export function PlainAttachments({
  url,
  alt,
  editing,
  picture,
  text,
  uploads,
  urlError,
  imageError,
  altError,
}: {
  url: string;
  alt: string;
  editing: boolean;
  /** The edited post is a picture. */
  picture: boolean;
  /** The edited post is text: it takes no link. */
  text: boolean;
  uploads: boolean;
  urlError: ReactNode;
  imageError: ReactNode;
  altError: ReactNode;
}) {
  const { t } = useTranslate();
  if (text) return null;
  if (picture) return <input type="hidden" name="url" value={url} />;
  return (
    <div className="cmp-plain cmp-plain__fields">
      <PlainField label={t('composer', 'link.label')} name="url" type="url" value={url} error={urlError} />
      {!editing && uploads && (
        <>
          <PlainField
            label={t('composer', 'attach.picture')}
            name="image"
            type="file"
            description={t('composer', 'picture.hint')}
            error={imageError}
          />
        </>
      )}
      {/* A cross-posted picture has its alt text while uploads are off, too. */}
      {!editing && (uploads || alt !== '') && (
        <PlainField label={t('composer', 'alt.label')} name="alt" type="text" value={alt} error={altError} />
      )}
      {!editing && !uploads && (
        <Text as="p" size="sm" color="muted" className="cmp__flat">
          {t('composer', 'picture.off')}
        </Text>
      )}
    </div>
  );
}

export function PlainNsfw({ checked, forced }: { checked: boolean; forced: boolean }) {
  const { t } = useTranslate();
  return (
    <div className="cmp-plain">
      <Checkbox name="nsfw" defaultChecked={checked} disabled={forced} description={forced ? t('composer', 'nsfw.forced') : undefined}>
        {t('composer', 'nsfw.label')}
      </Checkbox>
    </div>
  );
}
