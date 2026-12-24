import { Text } from '@feddit-core/ui/components/text';
import { ToggleButton, ToggleButtonGroup } from '@feddit-core/ui/components/toggle-button-group';
import { useHydrated } from '@feddit-core/ui/composer/use-hydrated.ts';
import { schemes, toScheme, type Scheme } from '@feddit-core/ui/theme/root';
import { useTranslate } from '../../../i18n/use-translate.ts';
import { PageSection } from '../../../shell/page-section.tsx';
import { usePrefs } from '../../../shell/prefs.tsx';

/**
 * One choice of how pages show, kept in the display cookie, as a section of the Account tab with a Mux
 * ToggleButtonGroup. It needs scripts: it is disabled until hydration, and with scripts off the whole section is not
 * shown (settings.css).
 */
function DisplayChoice<Value extends string>({
  id,
  label,
  hint,
  options,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  hint: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
  disabled: boolean;
}) {
  return (
    <div className="settings__display">
      <PageSection id={id} title={label}>
        <ToggleButtonGroup
          aria-label={label}
          selectionMode="single"
          disallowEmptySelection
          disabled={disabled}
          selectedIds={[value]}
          onSelectionChange={([id]) => {
            const chosen = options.find((option) => option.value === id);
            if (chosen) onChange(chosen.value);
          }}
        >
          {options.map((option) => (
            <ToggleButton key={option.value} id={option.value}>
              {option.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Text as="p" color="muted" size="sm">
          {hint}
        </Text>
      </PageSection>
    </div>
  );
}

/**
 * Appearance: System, Light or Dark. Controlled, so the gallery can show it without changing its own scheme (each sample
 * with its own `id`). A visitor has the light and dark switch at the foot of the sidebar (shell/theme-toggle.tsx) instead.
 */
export function AppearanceChoice({
  id = 'appearance',
  value,
  onChange,
  disabled = false,
}: {
  id?: string;
  value: Scheme;
  onChange: (scheme: Scheme) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslate();
  return (
    <DisplayChoice
      id={id}
      label={t('shell', 'theme.menu')}
      hint={t('settings', 'appearance.hint')}
      options={schemes.map((scheme) => ({ value: scheme, label: t('shell', `theme.${scheme}`) }))}
      value={value}
      onChange={onChange}
      disabled={disabled}
    />
  );
}

/** The viewer's stored scheme (prefs.scheme, the display cookie), applied at once as it changes. */
export function AppearanceSection() {
  const { prefs, setPrefs } = usePrefs();
  const hydrated = useHydrated();
  return <AppearanceChoice value={toScheme(prefs.scheme)} onChange={(scheme) => setPrefs({ scheme })} disabled={!hydrated} />;
}

/** The order of the starred communities in the sidebar and the directory (prefs.starred), applied at once as it changes. */
export function StarredSection() {
  const { t } = useTranslate();
  const { prefs, setPrefs } = usePrefs();
  const hydrated = useHydrated();
  return (
    <DisplayChoice
      id="starred"
      label={t('settings', 'starred.title')}
      hint={t('settings', 'starred.hint')}
      options={(['az', 'mine'] as const).map((order) => ({ value: order, label: t('settings', `starred.${order}`) }))}
      value={prefs.starred}
      onChange={(starred) => setPrefs({ starred })}
      disabled={!hydrated}
    />
  );
}
