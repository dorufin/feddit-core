import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { ageInWords, localTimesScript, Time, timeText, TimeZoneNote, type TimeShape } from './time.tsx';

const now = new Date('2026-11-09T12:00:00Z');

// The spaces are no-break ones, so an age wraps as a whole.
const age = (iso: string) => ageInWords(iso, now, 'en-US').replaceAll('\u00a0', ' ');

test('ages are the largest whole unit in words, always with a number, at least a minute', () => {
  expect(ageInWords('2026-10-19T12:00:00Z', now, 'en-US')).toBe('3\u00a0weeks\u00a0ago');
  expect(age('2026-11-02T12:00:00Z')).toBe('1 week ago');
  expect(age('2026-11-09T11:59:40Z')).toBe('1 minute ago');
  expect(age('2026-11-09T09:00:00Z')).toBe('3 hours ago');
  expect(age('2026-11-08T12:00:00Z')).toBe('1 day ago');
  // A time in the future (clock skew) reads as the minimum, not a negative age.
  expect(age('2026-11-09T12:05:00Z')).toBe('1 minute ago');
});

const iso = '2026-11-03T23:30:00Z';
const shapes: TimeShape[] = ['date', 'date-time', 'time', 'day', 'month'];

test('each shape in UTC, with the zone named beside a full time', () => {
  const text = (locale: string) => shapes.map((shape) => timeText(iso, shape, locale, 'UTC'));
  expect(text('en-US')).toEqual(['Nov 3, 2026', 'Nov 3, 2026, 11:30 PM UTC', '23:30', 'Tue, Nov 3, 2026', 'Nov 2026']);
  expect(text('de-DE')).toEqual(['3. Nov. 2026', '3. Nov. 2026, 23:30 UTC', '23:30', 'Di., 3. Nov. 2026', 'Nov. 2026']);
});

test('another zone moves the day, the month and the year with the time, and follows daylight saving', () => {
  const tokyo = (at: string) => shapes.map((shape) => timeText(at, shape, 'en-US', 'Asia/Tokyo'));
  expect(tokyo('2026-12-31T15:05:00Z')).toEqual(['Jan 1, 2027', 'Jan 1, 2027, 12:05 AM GMT+9', '00:05', 'Fri, Jan 1, 2027', 'Jan 2027']);
  // Sydney's clocks go forward at 16:00 UTC on 3 October 2026.
  const sydney = (at: string) => timeText(at, 'date-time', 'en-US', 'Australia/Sydney');
  expect(sydney('2026-10-03T15:59:00Z')).toBe('Oct 4, 2026, 01:59 AM GMT+10');
  expect(sydney('2026-10-03T16:00:00Z')).toBe('Oct 4, 2026, 03:00 AM GMT+11');
});

test('the server prints UTC, marked with its shape for the script', () => {
  expect(renderToStaticMarkup(<Time iso={iso} locale="en-US" format="date" />)).toBe(
    '<time dateTime="2026-11-03T23:30:00Z" title="Nov 3, 2026, 11:30 PM UTC" data-time="date">Nov 3, 2026</time>',
  );
  expect(renderToStaticMarkup(<TimeZoneNote utc="In UTC." local="In yours." />)).toBe(
    '<span data-time="zone" data-local="In yours.">In UTC.</span>',
  );
});

test('the age stays the default, unmarked, with the exact date after it for assistive technology', () => {
  const html = renderToStaticMarkup(<Time iso={iso} locale="en-US" now={new Date('2026-11-04T02:30:00Z')} />);
  expect(html).toMatch(
    /^<time dateTime="2026-11-03T23:30:00Z" title="Nov 3, 2026, 11:30 PM UTC"><span>3\u00a0hours\u00a0ago<\/span><span class="[^"]*\bpb-sr">/,
  );
  expect(html).toMatch(/>, Nov 3, 2026, 11:30 PM UTC<\/span><\/time>$/);
});

/** Runs the head script on a page of marked elements, in a browser whose zone is `zone`; `parsed` is what the observer then hears. */
function runScript(zone: string | undefined, elements: object[]) {
  const Real = Intl.DateTimeFormat;
  let parsed = () => {};
  let watching = false;
  class Observer {
    constructor(callback: () => void) {
      parsed = callback;
    }
    observe() {
      watching = true;
    }
  }
  // Without options it answers for the browser: its own zone.
  const DateTimeFormat = function (locale?: string, options?: Intl.DateTimeFormatOptions) {
    return options ? new Real(locale, options) : { resolvedOptions: () => ({ timeZone: zone }) };
  };
  const document = { documentElement: { lang: 'en-US' }, querySelectorAll: () => elements, addEventListener: () => {} };
  new Function('document', 'MutationObserver', 'Intl', localTimesScript)(document, Observer, { DateTimeFormat });
  return { parsed: () => parsed(), watching };
}

const element = (format: string, textContent: string) => ({
  dateTime: iso,
  title: '',
  textContent,
  dataset: { time: format, local: 'Yours' },
});

test('the head script writes the text the component then renders, for every shape', () => {
  for (const zone of ['Asia/Tokyo', 'America/St_Johns']) {
    const elements = shapes.map((shape) => element(shape, timeText(iso, shape, 'en-US', 'UTC')));
    const note = element('zone', 'In UTC.');
    runScript(zone, [...elements, note]).parsed();
    expect(elements.map(({ textContent }) => textContent)).toEqual(shapes.map((shape) => timeText(iso, shape, 'en-US', zone)));
    expect(new Set(elements.map(({ title }) => title))).toEqual(new Set([timeText(iso, 'date-time', 'en-US', zone)]));
    expect(note.textContent).toBe('Yours');
  }
});

test('the head script writes a time again when the rest of its text arrives after it', () => {
  const time = element('date', '');
  const { parsed } = runScript('Asia/Tokyo', [time]);
  parsed();
  time.textContent += 'Nov 3, 2026';
  parsed();
  expect(time.textContent).toBe('Nov 4, 2026');
});

test('the head script leaves UTC alone, and a zone the browser will not name or its formatter refuses', () => {
  for (const zone of ['UTC', undefined, 'Etc/Unknown']) expect(runScript(zone, []).watching).toBe(false);
});
