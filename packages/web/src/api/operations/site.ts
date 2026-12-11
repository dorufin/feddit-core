import { software } from '@feddit-core/federation/http';
import { localHandles } from '@feddit-core/core/identity/handles';
import { readSetting } from '@feddit-core/core/settings/read';
import { SiteSummary } from '@feddit-core/schema/api/site';
import { defineOperation } from '../operation.ts';

export const operation = defineOperation({
  method: 'GET',
  path: '/site',
  scope: 'none',
  summary: "The instance's name, description, software and whether sign-up is on.",
  response: SiteSummary,
  handle: async () => {
    const [name, description, registration, { host }] = await Promise.all([
      readSetting('site.name'),
      readSetting('site.description'),
      readSetting('registration.enabled'),
      localHandles(),
    ]);
    return {
      // An unnamed instance goes by its host, as the pages show it.
      name: name || host,
      description,
      host,
      software: { name: software.name, version: software.version },
      // The beta registers people by invitation only (NodeInfo says openRegistrations: false).
      registration: { enabled: registration, inviteRequired: true },
    };
  },
});
