import {
  sidebarAudiences,
  topGroup,
  type SidebarAudience,
  type SidebarEntry,
  type SidebarLayout,
  type SidebarSection,
} from '@feddit-core/schema/sidebar';
import { sidebarHrefKind, sidebarLabelMax, sidebarHrefMax } from '@feddit-core/schema/sidebar-check';
import { isSidebarIconName, sidebarIconNames, type SidebarIconName } from '@feddit-core/schema/sidebar-icons';
import { Button } from '@feddit-core/ui/components/button';
import { Dialog } from '@feddit-core/ui/components/dialog';
import { sidebarIcons } from '@feddit-core/ui/components/icons-sidebar';
import { RadioGroup } from '@feddit-core/ui/components/radio-group';
import { SearchField } from '@feddit-core/ui/components/search-field';
import { Select } from '@feddit-core/ui/components/select';
import { Switch } from '@feddit-core/ui/components/switch';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { ToggleButton, ToggleButtonGroup } from '@feddit-core/ui/components/toggle-button-group';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslate } from '../../i18n/use-translate.ts';
import { builtinRow } from '../sidebar-builtins.ts';
import { groupName, sectionName } from './names.ts';

// The sidebar editor's dialogs (Mux Dialog): a link's (add or edit), a built-in row's (its label and icon), a
// section's (add or edit), and the confirmations. Each keeps its own fields until Done hands them over; Enter in a
// field is Done too, since the fields are a form.

/** An icon's name as people read it: "book open" for book-open. */
const spoken = (name: SidebarIconName) => name.replaceAll('-', ' ');

/** The searchable grid of the bundled icons, No icon first. The chosen one shows beside the heading. */
function IconPicker({ value, onChange }: { value: SidebarIconName | null; onChange: (icon: SidebarIconName | null) => void }) {
  const { t } = useTranslate();
  const [query, setQuery] = useState('');
  const labelId = useId();
  const words = query.trim().toLowerCase();
  const shown = sidebarIconNames.filter((name) => spoken(name).includes(words) || name.includes(words));
  const Chosen = value ? sidebarIcons[value] : null;
  return (
    <div className="se-picker">
      <div className="se-picker__head">
        <Text as="span" id={labelId} variant="label" size="sm">
          {t('sidebar', 'field.icon')}
        </Text>
        <span className="se-picker__chosen">
          {Chosen && (
            <Text color="muted" className="se-picker__glyph">
              <Chosen />
            </Text>
          )}
          <Text size="sm" color="muted">
            {value ? spoken(value) : t('sidebar', 'icon.noneHint')}
          </Text>
        </span>
      </div>
      <SearchField
        aria-label={t('sidebar', 'icon.search')}
        placeholder={t('sidebar', 'icon.search')}
        value={query}
        onChange={setQuery}
        size="sm"
      />
      <div className="se-picker__scroll">
        <ToggleButtonGroup
          aria-labelledby={labelId}
          size="sm"
          selectionMode="single"
          disallowEmptySelection
          selectedIds={[value ?? 'none']}
          onSelectionChange={(ids) => {
            const [id] = ids;
            if (id !== undefined) onChange(isSidebarIconName(id) ? id : null);
          }}
          className="se-picker__grid"
        >
          <ToggleButton id="none">{t('sidebar', 'icon.none')}</ToggleButton>
          {shown.map((name) => {
            const Icon = sidebarIcons[name];
            return (
              <ToggleButton key={name} id={name} aria-label={spoken(name)}>
                <Icon />
              </ToggleButton>
            );
          })}
        </ToggleButtonGroup>
      </div>
      {shown.length === 0 && (
        <Text size="sm" color="muted">
          {t('sidebar', 'icon.empty')}
        </Text>
      )}
    </div>
  );
}

/** A dialog whose fields are one form, so Enter in a field is Done; `extra` goes before Cancel (a Delete). */
function FormDialog({
  title,
  done,
  onDone,
  onClose,
  extra,
  children,
}: {
  title: string;
  done: string;
  onDone: () => void;
  onClose: () => void;
  extra?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslate();
  const formId = useId();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onDone();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      panelClassName="se-dialog"
      actions={
        <>
          {extra}
          <Button variant="neutral" onActivate={onClose}>
            {t('sidebar', 'dialog.cancel')}
          </Button>
          <Button variant="primary" type="submit" form={formId}>
            {done}
          </Button>
        </>
      }
    >
      <form id={formId} className="se-form" noValidate onSubmit={submit}>
        {children}
      </form>
    </Dialog>
  );
}

/** A label as it is saved: trimmed, at most 40 characters; '' for none. */
const trimmed = (label: string) => label.trim().slice(0, sidebarLabelMax);

type LinkEntry = Extract<SidebarEntry, { kind: 'link' }>;

/**
 * Add link, or Edit link (`link`, in `group`): label, address (a path or an https address, which it says as it is
 * typed), icon, new tab, who sees it and its section. Done hands over the link and the group it goes in.
 */
export function LinkDialog({
  layout,
  siteName,
  link,
  group,
  newId,
  onDone,
  onDelete,
  onClose,
}: {
  layout: SidebarLayout;
  siteName: string;
  link?: LinkEntry;
  group: string;
  newId: () => string;
  onDone: (link: LinkEntry, group: string) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslate();
  const [label, setLabel] = useState(link?.label ?? '');
  const [href, setHref] = useState(link?.href ?? '');
  const [icon, setIcon] = useState<SidebarIconName | null>(link?.icon ?? null);
  const [newTab, setNewTab] = useState(link?.newTab ?? false);
  const [audience, setAudience] = useState<SidebarAudience>(link?.audience ?? 'everyone');
  const [place, setPlace] = useState(group);
  const [tried, setTried] = useState(false);
  const kind = sidebarHrefKind(href.trim());
  const host = kind === 'external' ? (URL.parse(href.trim())?.host ?? '') : '';
  const where =
    kind === 'internal'
      ? t('sidebar', 'field.address.internal')
      : kind === 'external'
        ? t('sidebar', 'field.address.external', { host })
        : t('sidebar', 'field.address.hint');
  const groups = [topGroup, ...layout.sections.map(({ id }) => id)];
  const done = () => {
    setTried(true);
    if (!trimmed(label) || !kind) return;
    onDone(
      {
        kind: 'link',
        id: link?.id ?? newId(),
        label: trimmed(label),
        href: href.trim(),
        ...(icon && { icon }),
        ...(newTab && { newTab: true }),
        ...(audience !== 'everyone' && { audience }),
        ...(link?.hidden && { hidden: true }),
      },
      place,
    );
  };
  return (
    <FormDialog
      title={t('sidebar', link ? 'dialog.editLink' : 'dialog.addLink')}
      done={t('sidebar', link ? 'dialog.done' : 'dialog.addLink')}
      onDone={done}
      onClose={onClose}
      extra={
        onDelete && (
          <Button variant="danger-ghost" className="se-dialog__delete" onActivate={onDelete}>
            {t('sidebar', 'dialog.deleteLink')}
          </Button>
        )
      }
    >
      <TextField
        label={t('sidebar', 'field.label')}
        description={t('sidebar', 'field.label.one')}
        value={label}
        onChange={setLabel}
        maxLength={sidebarLabelMax}
        required
        invalid={tried && !trimmed(label)}
        errorMessage={t('sidebar', 'field.label.required')}
        autoFocus
      />
      <TextField
        label={t('sidebar', 'field.address')}
        type="url"
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        value={href}
        onChange={setHref}
        maxLength={sidebarHrefMax}
        description={where}
        required
        invalid={tried && !kind}
        errorMessage={t('sidebar', 'field.address.invalid')}
      />
      <IconPicker value={icon} onChange={setIcon} />
      <Switch label={t('sidebar', 'field.newTab')} selected={newTab} onChange={setNewTab} />
      <RadioGroup<SidebarAudience>
        label={t('sidebar', 'field.audience')}
        value={audience}
        onChange={setAudience}
        options={sidebarAudiences.map((value) => ({ value, label: t('sidebar', `audience.${value}`) }))}
      />
      <Select
        label={t('sidebar', 'field.section')}
        items={groups.map((id) => ({ id, label: groupName(t, layout, id, siteName) }))}
        value={place}
        onChange={setPlace}
      />
    </FormDialog>
  );
}

type BuiltinEntry = Extract<SidebarEntry, { kind: 'builtin' }>;

/** Edit a built-in row: its label (empty for its own name, in every language) and its icon. */
export function BuiltinDialog({
  entry,
  onDone,
  onClose,
}: {
  entry: BuiltinEntry;
  onDone: (patch: Partial<BuiltinEntry>) => void;
  onClose: () => void;
}) {
  const { t } = useTranslate();
  const shipped = builtinRow(t, entry.id);
  const [label, setLabel] = useState(entry.label ?? '');
  const [icon, setIcon] = useState<SidebarIconName | null>(entry.icon === undefined ? shipped.icon : entry.icon);
  const done = () => onDone({ label: trimmed(label) || undefined, icon: icon === shipped.icon ? undefined : icon });
  return (
    <FormDialog
      title={t('sidebar', 'dialog.editItem', { name: entry.label ?? shipped.label })}
      done={t('sidebar', 'dialog.done')}
      onDone={done}
      onClose={onClose}
    >
      <TextField
        label={t('sidebar', 'field.label')}
        description={t('sidebar', 'field.label.default', { name: shipped.label })}
        placeholder={shipped.label}
        value={label}
        onChange={setLabel}
        maxLength={sidebarLabelMax}
        autoFocus
      />
      <IconPicker value={icon} onChange={setIcon} />
    </FormDialog>
  );
}

/**
 * Add section, or Edit section (`section`): its heading, and for an admin's own section who sees it. A built-in
 * section's heading may be emptied for its own name (the site section's: the site's name).
 */
export function SectionDialog({
  section,
  siteName,
  newId,
  onDone,
  onDelete,
  onClose,
}: {
  section?: SidebarSection;
  siteName: string;
  newId: () => string;
  onDone: (section: SidebarSection) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslate();
  const builtin = section?.kind === 'builtin';
  const shipped = builtin ? sectionName(t, { ...section, label: undefined }, siteName) : '';
  const [label, setLabel] = useState(section?.label ?? '');
  const [audience, setAudience] = useState<SidebarAudience>((section?.kind === 'custom' && section.audience) || 'everyone');
  const [tried, setTried] = useState(false);
  const done = () => {
    setTried(true);
    const heading = trimmed(label);
    if (section?.kind === 'builtin') return onDone({ ...section, label: heading || undefined });
    if (!heading) return;
    const { audience: _audience, ...rest } = section?.kind === 'custom' ? section : { kind: 'custom' as const, id: newId(), items: [] };
    onDone({ ...rest, label: heading, ...(audience !== 'everyone' && { audience }) });
  };
  return (
    <FormDialog
      title={t('sidebar', section ? 'dialog.editSection' : 'dialog.addSection')}
      done={t('sidebar', section ? 'dialog.done' : 'dialog.addSection')}
      onDone={done}
      onClose={onClose}
      extra={
        onDelete && (
          <Button variant="danger-ghost" className="se-dialog__delete" onActivate={onDelete}>
            {t('sidebar', 'dialog.deleteSection')}
          </Button>
        )
      }
    >
      <TextField
        label={t('sidebar', 'field.heading')}
        description={builtin ? t('sidebar', 'field.label.default', { name: shipped }) : t('sidebar', 'field.label.one')}
        placeholder={builtin ? shipped : undefined}
        value={label}
        onChange={setLabel}
        maxLength={sidebarLabelMax}
        required={!builtin}
        invalid={!builtin && tried && !trimmed(label)}
        errorMessage={t('sidebar', 'field.heading.required')}
        autoFocus
      />
      {!builtin && (
        <RadioGroup<SidebarAudience>
          label={t('sidebar', 'field.audience')}
          value={audience}
          onChange={setAudience}
          options={sidebarAudiences.map((value) => ({ value, label: t('sidebar', `audience.${value}`) }))}
        />
      )}
    </FormDialog>
  );
}

/** A confirmation with Cancel and its danger action, pending (busy) while `pending`. */
export function ConfirmDialog({
  title,
  body,
  action,
  pending = false,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  body: string;
  action: string;
  pending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslate();
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !pending && onClose()}
      title={title}
      actions={
        <>
          <Button variant="neutral" onActivate={onClose} disabled={pending}>
            {t('sidebar', 'dialog.cancel')}
          </Button>
          <Button variant="danger" onActivate={onConfirm} pending={pending}>
            {action}
          </Button>
        </>
      }
    >
      <Text as="p">{body}</Text>
      {children}
    </Dialog>
  );
}
