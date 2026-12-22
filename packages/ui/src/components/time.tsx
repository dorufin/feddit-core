// Ages in words ("3 weeks ago"), dates, dates with times and clock times for <time>, in the request's locale.
import { Text } from './text.tsx';

const units = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
] as const;

const ageFormats = new Map<string, Intl.RelativeTimeFormat>();
function ageFormat(locale: string) {
  let format = ageFormats.get(locale);
  if (!format) {
    // Always a number: "1 week ago", never "last week".
    format = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
    ageFormats.set(locale, format);
  }
  return format;
}

/**
 * "3 weeks ago", "vor 3 Wochen": the largest whole unit since `iso`, at least a minute. A whole phrase, so no
 * sentence adds its own "ago". Its spaces do not break, so in a tight line it wraps whole.
 */
export function ageInWords(iso: string, now: Date, locale: string): string {
  const seconds = Math.max(0, (now.getTime() - Date.parse(iso)) / 1000);
  const [unit, size] = units.find(([, size]) => seconds >= size) ?? (['minute', 60] as const);
  return ageFormat(locale)
    .format(-Math.max(1, Math.floor(seconds / size)), unit)
    .replaceAll(' ', '\u00a0');
}

const dateTimeFormats = new Map<string, Intl.DateTimeFormat>();
function dateTimeFormat(locale: string, withTime: boolean) {
  const key = `${locale}/${withTime ? 'date-time' : 'date'}`;
  let format = dateTimeFormats.get(key);
  if (!format) {
    // Explicit fields, not dateStyle: browsers refuse a style combined with timeZoneName.
    format = new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      ...(withTime ? { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' } : {}),
      timeZone: 'UTC',
    });
    dateTimeFormats.set(key, format);
  }
  return format;
}

/** Date and time in UTC, so the server and the browser print the same text. */
export function absoluteTime(iso: string, locale: string): string {
  return dateTimeFormat(locale, true).format(new Date(iso));
}

/** The date alone ("Nov 3, 2026", "3. Nov. 2026"), in UTC like `absoluteTime`. */
export function absoluteDate(iso: string, locale: string): string {
  return dateTimeFormat(locale, false).format(new Date(iso));
}

const clockFormats = new Map<string, Intl.DateTimeFormat>();

/** The clock time alone, 24-hour, in UTC ("09:05"): a row under a day's heading. */
export function absoluteClock(iso: string, locale: string): string {
  let format = clockFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
    clockFormats.set(locale, format);
  }
  return format.format(new Date(iso));
}

const clock = () => new Date();

export interface TimeProps {
  iso: string;
  locale: string;
  /**
   * `age` (the default): the age in words ("3 weeks ago"), with the exact date read after it. `date`: the
   * date alone. `date-time`: the date and time in UTC. `time`: the clock time alone, 24-hour, in
   * UTC (under a heading that names the day). The full date and time is always the `title`.
   */
  format?: 'age' | 'date' | 'date-time' | 'time';
  /** The clock for the age, so a test or a story can fix it. */
  now?: Date | undefined;
}

/**
 * A <time> for `iso`. The age depends on the clock, so the server's text can differ from the
 * browser's by a unit; the browser keeps the server's until the next render. The dates are in
 * UTC, so they match on both sides. An age also carries the exact date as hidden text, so it is
 * in what assistive technology reads ("3 weeks ago, Nov 3, 2026, 11:30 PM UTC"), which `title` is not;
 * the title stays for a pointer's hover.
 */
export function Time({ iso, locale, format = 'age', now }: TimeProps) {
  const title = absoluteTime(iso, locale);
  if (format === 'age')
    return (
      <time dateTime={iso} title={title}>
        <span suppressHydrationWarning>{ageInWords(iso, now ?? clock(), locale)}</span>
        <Text className="pb-sr">, {title}</Text>
      </time>
    );
  return (
    <time dateTime={iso} title={title}>
      {format === 'date' ? absoluteDate(iso, locale) : format === 'time' ? absoluteClock(iso, locale) : title}
    </time>
  );
}
