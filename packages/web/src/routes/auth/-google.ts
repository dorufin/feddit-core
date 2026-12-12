import { googleEnabled } from '@feddit-core/core/identity/google';
import { createServerFn } from '@tanstack/react-start';

/** Whether the instance offers Google (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET set): the pages show its button only then. */
export const loadGoogle = createServerFn({ method: 'GET' }).handler(() => ({ google: googleEnabled() }));
