import type { SiteBrand } from '@feddit-core/schema/site-settings';

/** The colours a custom page is given, as `--feddit-<name>`, each from one of Mux UI's semantic tokens. */
export const tokens = {
  background: 'surface-background',
  surface: 'surface-subtle',
  text: 'content-default',
  strong: 'content-strong',
  muted: 'content-muted',
  line: 'border-default',
  field: 'border-indicator',
  brand: 'content-link',
  button: 'action-background',
  'button-hover': 'action-background-hover',
  'on-button': 'action-foreground',
  focus: 'focus-ring',
} as const;

type Colours = Record<keyof typeof tokens, string>;

/**
 * Their values under each `site.brand`: a sealed page cannot carry Mux UI's sheet. Worked out from the sheets by
 * colours.test.ts, which fails with the new values when one of them changes.
 */
export const colours: Record<SiteBrand, Record<'light' | 'dark', Colours>> = {
  '': {
    light: {
      background: '#f9f8f8',
      surface: '#c1bebb36',
      text: '#2b2826',
      strong: '#2b2826',
      muted: '#5f5954',
      line: '#d5d2d1',
      field: '#a9a4a0',
      brand: '#02485b',
      button: '#025768',
      'button-hover': '#02485b',
      'on-button': '#e6f0f0',
      focus: '#025768',
    },
    dark: {
      background: '#0e0e0d',
      surface: '#45403d25',
      text: '#dad7d6',
      strong: '#dad7d6',
      muted: '#b5b1ae',
      line: '#79716b',
      field: '#5f5954',
      brand: '#90babd',
      button: '#539198',
      'button-hover': '#7badb1',
      'on-button': '#012334',
      focus: '#539198',
    },
  },
  feddit: {
    light: {
      background: '#ffffff',
      surface: '#c9d0d630',
      text: '#2c3439',
      strong: '#2c3439',
      muted: '#4b555d',
      line: '#dde3e7',
      field: '#adb6bd',
      brand: '#00688e',
      button: '#007ba7',
      'button-hover': '#00688e',
      'on-button': '#f7fbfd',
      focus: '#007ba7',
    },
    dark: {
      background: '#141a1d',
      surface: '#5b67702c',
      text: '#e2e7eb',
      strong: '#e2e7eb',
      muted: '#bbc3ca',
      line: '#5b6770',
      field: '#4b555d',
      brand: '#a8cbde',
      button: '#6199b7',
      'button-hover': '#95bfd6',
      'on-button': '#002b3d',
      focus: '#6199b7',
    },
  },
};
