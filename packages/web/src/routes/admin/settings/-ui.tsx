import { TextArea } from '@feddit-core/ui/components/mux-text-area';
import { Text } from '@feddit-core/ui/components/text';
import type { ReactNode, Ref, TextareaHTMLAttributes } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { Denial } from '../-denial.tsx';
import type { Access } from './-access.ts';

// Pieces the admin Settings and Pages routes share. The admin stylesheet is linked by the
// admin layout route (admin/route.tsx), so every admin page has it.

/** A section heading inside an admin page (Commons: label text in the strong colour). */
export function SectionTitle({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <Text as="h2" variant="label" size="md" id={id} className="adm-section__title">
      {children}
    </Text>
  );
}

/** What a page says when the visitor may not use it: not an admin, two-factor is off, or this session skipped it. */
export function AccessNotice({ access }: { access: Exclude<Access, 'ok'> }) {
  const { t } = useTranslate();
  return (
    <div className="adm-page">
      <Denial
        access={access}
        copy={{
          needsTwoFactor: t('admin', 'access.needsTwoFactor'),
          securityLink: t('admin', 'access.securityLink'),
          notAdmin: t('admin', 'access.notAdmin'),
        }}
      />
    </div>
  );
}

/**
 * A labelled multi-line field on Mux UI's TextArea parts, with its hint and, when marked, its
 * error, both tied to the control. Native textarea attributes (`name`, `rows`, `form`) reach the
 * control; the value goes to the field root, which owns it and tells `onText` of every change, text
 * typed before the page hydrated included.
 */
export function AreaField({
  label,
  hint,
  error,
  defaultValue,
  value,
  onText,
  ...area
}: {
  label: string;
  hint?: ReactNode;
  error?: string | undefined;
  onText?: (text: string) => void;
  ref?: Ref<HTMLTextAreaElement>;
} & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <TextArea.Root
      invalid={Boolean(error)}
      defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
      value={value === undefined ? undefined : String(value)}
      onChange={onText}
    >
      <TextArea.Label>{label}</TextArea.Label>
      <TextArea.TextArea {...area} />
      {hint && <TextArea.Description>{hint}</TextArea.Description>}
      {error && <TextArea.Error>{error}</TextArea.Error>}
    </TextArea.Root>
  );
}
