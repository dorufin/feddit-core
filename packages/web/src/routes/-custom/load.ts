import { customPageAt } from '@feddit-core/core/custom-pages/read';
import { createServerFn } from '@tanstack/react-start';
import { type } from 'arktype';
import { input } from '../../server/input.ts';

/** The custom page live at an address, without its code (its frame loads that sealed); null for none. */
export const loadCustomPage = createServerFn({ method: 'GET' })
  .validator(input(type({ address: 'string' })))
  .handler(async ({ data }) => {
    const custom = await customPageAt(data.address);
    return custom && { custom };
  });
