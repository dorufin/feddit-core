import type { CommentMenuSection } from '@feddit-core/ui/components/comment-thread';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useTranslate } from '../../../../../i18n/use-translate.ts';
import type { ContentActionProps } from '../../../../-actions/props.ts';
import { contentModForms, ModDialogs, toolSections, type ModDialogState } from '../../../../modlog/-ui/mod-tools.tsx';

/**
 * A moderator's tools for a list of comment rows (a thread, a profile's comments): each row's Remove or Restore
 * comment and Ban author in its More actions menu, under "Mod tools" (`sectionsOf`), each opening its form in a centred dialog
 * (`dialogs`, rendered once for the list with the open row's slot props). Without scripts the rows keep the
 * forms in place (actions/moderate.tsx). No address opens these: a person card's Ban goes to the comment's own
 * page, whose aside has the tools (permalink-page.tsx).
 */
export function useRowMod() {
  const { t, locale } = useTranslate();
  const router = useRouter();
  // Which row's form is open (or closing): the form as it was when opened, as useModDialog keeps it.
  const [shown, setShown] = useState<(ModDialogState & { target: string }) | null>(null);
  // The rows call this while they render, so it keeps its identity while the locale does (their memo holds).
  const sectionsOf = useCallback(
    (props: ContentActionProps): CommentMenuSection[] =>
      toolSections(t, router, contentModForms(t, 'comment', props), (form) => setShown({ form, open: true, target: props.target.id })),
    // oxlint-disable-next-line react/exhaustive-deps
    [locale],
  );
  return {
    sectionsOf,
    /** The comment whose form is open or closing, for the caller to find its slot props. */
    target: shown?.target ?? null,
    /**
     * The open row's dialogs, from its slot props as they are now: after a removal the reload turns Remove into
     * Restore under the same id (ModDialogs keeps the closing one).
     */
    dialogs: (props: ContentActionProps | null) => (
      <ModDialogs
        forms={props ? contentModForms(t, 'comment', props) : []}
        shown={shown}
        onClose={() => setShown((current) => current && { ...current, open: false })}
      />
    ),
  };
}
