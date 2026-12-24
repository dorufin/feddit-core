import { insertSpoiler } from '@feddit-core/core/markdown/toolbar';
import { Badge } from '@feddit-core/ui/components/badge';
import { Button } from '@feddit-core/ui/components/button';
import { Card } from '@feddit-core/ui/components/card';
import { Checkbox } from '@feddit-core/ui/components/checkbox';
import { Group } from '@feddit-core/ui/components/group';
import { PlusIcon } from '@feddit-core/ui/components/icons';
import { ButtonLink } from '@feddit-core/ui/components/button-link';
import { Link } from '@feddit-core/ui/components/link';
import { Notice } from '@feddit-core/ui/components/notice';
import { Text } from '@feddit-core/ui/components/text';
import { TextField } from '@feddit-core/ui/components/text-field';
import { MarkdownEditor } from '@feddit-core/ui/composer/markdown-editor';
import { useRouter } from '@tanstack/react-router';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslate } from '../../../i18n/use-translate.ts';
import type { MessageKey } from '../../../i18n/translate.ts';
import { openInRouter } from '../../../shell/client-links.ts';
import { useRouteHydrated } from '../../../shell/hydration.ts';
import { communityPath, editCommunityPath, newCommunityPath } from '../../../shell/paths.ts';
import { previewBody } from '../../submit/-load.ts';
import { useEditorLabels } from '../../submit/-ui/labels.ts';
import { errorKey } from '../-errors.ts';
import { formLanguages, hasRules, problemsOf, readFormValues, startRules, type FieldProblem, type FormValues } from '../-form.ts';
import { PageHeader } from '../../../shell/view-header.tsx';

// The community form after the R2 mock community-form-page, in Mux UI: one page with a section
// index, each section an outlined Card, and a sticky save bar, for a new community (admins, and members while core lets them) and
// the edit page (owner, moderator, admin). It posts to its own address and works without
// JavaScript; hydrated, it checks the fields with the function the server uses, posts by fetch
// and keeps what was typed when something is refused.

export interface CommunityFormProps {
  /** A new community, with a name to choose; else an edit of `handle`, whose name is fixed. */
  handle: string | null;
  initial: FormValues;
  /** Only site admins may create a community now (`communities.member_create` is off): the save bar says so. */
  adminOnly: boolean;
  /** A refusal the last post came back with (?error=). */
  error: string | undefined;
}

// No icon and banner section: nothing can store a local community's images yet, so the form offers no picker.
const sections = ['basics', 'content', 'visibility'] as const;
type Section = (typeof sections)[number];

/** One part of the form: a named section holding an outlined Card with its heading. */
function FormSection({ id, title, children }: { id: Section; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <Card.Root variant="outlined" className="cm-section">
        <Card.Header>
          <Text as="h2" variant="title" size="sm" id={`${id}-title`}>
            {title}
          </Text>
        </Card.Header>
        <Card.Body className="cm-section-body">{children}</Card.Body>
      </Card.Root>
    </section>
  );
}

export function CommunityForm({ handle, initial, adminOnly, error }: CommunityFormProps) {
  const { t } = useTranslate();
  useRouteHydrated();
  const router = useRouter();
  const editorLabels = useEditorLabels();
  const creating = handle === null;
  const action = creating ? newCommunityPath : editCommunityPath(handle);
  const [description, setDescription] = useState(initial.description);
  const [nsfl, setNsfl] = useState(initial.nsfl);
  const [nsfw, setNsfw] = useState(initial.sensitive || initial.nsfl);
  const [problems, setProblems] = useState<Partial<Record<FieldProblem, true>>>({});
  const [failure, setFailure] = useState<string | undefined>(error);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const message = (key: string, params?: Record<string, string | number>) => t('communities', key as MessageKey<'communities'>, params);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const found = problemsOf(readFormValues(data), creating);
    setProblems(found);
    setFailure(undefined);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      const response = await fetch(action, { method: 'POST', body: data, headers: { accept: 'application/json' } });
      const answer = (await response.json()) as { redirect?: string; error?: string };
      if (answer.redirect) openInRouter(router, answer.redirect);
      else setFailure(answer.error ?? 'generic');
    } catch {
      setFailure('generic');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="cm-form" data-state={creating ? 'create' : 'edit'}>
      <PageHeader title={message(creating ? 'form.title.create' : 'form.title.edit')} />
      {handle !== null && (
        <Text as="p" color="muted" className="cm-form-head">
          !{handle}
        </Text>
      )}
      <div className="cm-form-layout">
        <nav className="cm-index" aria-label={message('form.index')}>
          <ul>
            {sections.map((section) => (
              <li key={section}>
                <Link className="pb-link-quiet" href={`#${section}`}>
                  {message(`form.section.${section}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <form
          method="post"
          action={action}
          onSubmit={(event) => void submit(event)}
          onChange={() => setDirty(true)}
          className="cm-form-body"
          noValidate
        >
          {failure && !failure.startsWith('name.') && (
            <Notice tone="danger" role="alert">
              {t('communities', errorKey(failure))}
            </Notice>
          )}
          {Object.keys(problems).length > 0 && (
            <Notice tone="danger" role="alert">
              {message('form.error.summary')}
            </Notice>
          )}

          <FormSection id="basics" title={message('form.section.basics')}>
            {creating ? (
              <TextField
                label={message('form.name.label')}
                name="name"
                defaultValue={initial.name}
                maxLength={50}
                autoComplete="off"
                required
                description={message('form.name.hint')}
                invalid={problems.name === true || failure?.startsWith('name.') === true}
                errorMessage={t('communities', errorKey(problems.name ? 'name.invalid' : failure))}
              />
            ) : (
              <div>
                <Text as="p">
                  <Text variant="label">{message('form.address')}</Text> !{handle} <Badge>{message('form.fixed')}</Badge>
                </Text>
                <Text as="p" size="sm" color="muted">
                  {message('form.name.fixed')}
                </Text>
              </div>
            )}
            <TextField
              label={message('form.displayName.label')}
              name="displayName"
              defaultValue={initial.displayName}
              maxLength={100}
              description={message('form.displayName.hint')}
              invalid={problems.displayName === true}
              errorMessage={message('form.error.displayName')}
            />
            <MarkdownEditor
              name="description"
              label={message('form.description.label')}
              value={description}
              onChange={(value) => {
                setDescription(value);
                setDirty(true);
              }}
              labels={editorLabels}
              insertSpoiler={(value, start, end) => insertSpoiler(value, start, end, t('composer', 'editor.spoilerTitle'))}
              renderPreview={async (source) => {
                const rendered = await previewBody({ data: { source } });
                if (!rendered) throw new Error('preview refused');
                return rendered.html;
              }}
              description={message('form.description.hint')}
              invalid={problems.description === true}
              errorMessage={message('form.error.description')}
              below={(apply, disabled) =>
                !hasRules(description) && (
                  <Button
                    type="button"
                    variant="neutral"
                    size="sm"
                    disabled={disabled}
                    onActivate={() => apply((value) => startRules(value, message('form.rules.heading')))}
                  >
                    <PlusIcon />
                    {message('form.rules.add')}
                  </Button>
                )
              }
            />
          </FormSection>

          <FormSection id="content" title={message('form.section.content')}>
            <Checkbox name="sensitive" checked={nsfw || nsfl} disabled={nsfl} onChange={setNsfw} description={message('form.nsfw.hint')}>
              {message('form.nsfw.label')}
            </Checkbox>
            <Checkbox
              name="nsfl"
              checked={nsfl}
              onChange={(checked) => {
                setNsfl(checked);
                setDirty(true);
              }}
              description={message('form.nsfl.hint')}
            >
              {message('form.nsfl.label')}
            </Checkbox>
            <Checkbox name="restricted" defaultChecked={initial.restricted} description={message('form.restricted.hint')}>
              {message('form.restricted.label')}
            </Checkbox>
            {/* A Mux Group named by its label; the app's Checkbox keeps each box drawn right without script. */}
            <div className="cm-languages">
              <Text as="span" variant="label" id="languages-label">
                {message('form.languages.legend')}
              </Text>
              <Group aria-labelledby="languages-label" aria-describedby="languages-hint" className="cm-language-boxes">
                {formLanguages.map((code) => (
                  <Checkbox key={code} name={`lang.${code}`} defaultChecked={initial.languages.includes(code)}>
                    {message(`form.language.${code}`)}
                  </Checkbox>
                ))}
              </Group>
              <Text as="p" size="sm" color="muted" id="languages-hint">
                {message('form.languages.hint')}
              </Text>
            </div>
          </FormSection>

          <FormSection id="visibility" title={message('form.section.visibility')}>
            <Checkbox name="discoverable" defaultChecked={initial.discoverable} description={message('form.discoverable.hint')}>
              {message('form.discoverable.label')}
            </Checkbox>
            <Checkbox name="indexable" defaultChecked={initial.indexable} description={message('form.indexable.hint')}>
              {message('form.indexable.label')}
            </Checkbox>
          </FormSection>

          {!creating && (
            <Text as="p" size="sm" color="muted">
              {message('form.log')}
            </Text>
          )}

          <div className="cm-savebar">
            <Button type="submit" variant="primary" pending={busy}>
              {message(creating ? 'form.create' : 'form.save')}
            </Button>
            <ButtonLink href={creating ? '/' : communityPath({ handle })} variant="neutral">
              {message('form.cancel')}
            </ButtonLink>
            {creating && adminOnly && <Badge>{message('form.adminOnly')}</Badge>}
            <Text size="sm" color="muted" role="status">
              {dirty ? message('form.dirty') : ''}
            </Text>
          </div>
        </form>
      </div>
    </main>
  );
}
