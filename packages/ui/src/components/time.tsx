// Ages in words ("3 weeks ago"), dates, dates with times and clock times for <time>, in the request's locale and
// the visitor's time zone. The server does not know the zone and is never told it: it prints UTC, the script
// below puts the page's times in the browser's zone before they are painted, and React does the same as it hydrates.
import { useSyncExternalStore } from 'react';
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
 * "3 weeks ago": the largest whole unit since `iso`, at least a minute. A whole phrase, so no
 * sentence adds its own "ago". Its spaces do not break, so in a tight line it wraps whole.
 */
export function ageInWords(iso: string, now: Date, locale: string): string {
  const seconds = Math.max(0, (now.getTime() - Date.parse(iso)) / 1000);
  const [unit, size] = units.find(([, size]) => seconds >= size) ?? (['minute', 60] as const);
  return ageFormat(locale)
    .format(-Math.max(1, Math.floor(seconds / size)), unit)
    .replaceAll(' ', '\u00a0');
}

/**
 * What each shape prints. The one source for `timeText` and `localTimesScript`, so both write the same text.
 * Explicit fields, not dateStyle: browsers refuse a style combined with timeZoneName.
 */
const shapes = {
  /** "Nov 3, 2026" */
  date: { year: 'numeric', month: 'short', day: 'numeric' },
  /** "Nov 3, 2026, 11:30 PM UTC" */
  'date-time': { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' },
  /** "23:30": a row under a day's heading. */
  time: { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  /** "Tue, Nov 3, 2026": only in a `DayHeading`, which the script hides or shows by it. */
  day: { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' },
  /** "Nov 2026" */
  month: { year: 'numeric', month: 'short' },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

export type TimeShape = keyof typeof shapes;

const formats = new Map<string, Intl.DateTimeFormat>();

/** `iso` in one of the shapes, in `zone`. */
export function timeText(iso: string, shape: TimeShape, locale: string, zone: string): string {
  const key = `${locale}/${shape}/${zone}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { ...shapes[shape], timeZone: zone });
    formats.set(key, format);
  }
  return format.format(new Date(iso));
}

/** The browser's time zone, or UTC where it names none or one its own formatter refuses. */
function readZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return zone || 'UTC';
  } catch {
    return 'UTC';
  }
}

let browserZone: string | undefined;
const zoneInBrowser = () => (browserZone ??= readZone());
const zoneOnServer = () => 'UTC';
const never = () => () => {};

/** The zone times show in: the visitor's own, and UTC on the server and while the page hydrates. */
const useTimeZone = () => useSyncExternalStore(never, zoneInBrowser, zoneOnServer);

/**
 * The inline script in every page's head (`__root.tsx`): puts each date and clock time the server printed
 * (`data-pb-time` names its shape) in the browser's zone as the parser adds it, since a mutation observer runs
 * before the next paint, and hides and shows the day headings to match (`DayHeading`). It stops once the document is
 * parsed, and does nothing in UTC. A `<time>` can arrive before its text, or the text in two parts, so any whose
 * text is not what was last written is written again. An element it cannot read is left as it is.
 */
export const localTimesScript = `(function(d){try{var F=Intl.DateTimeFormat,z=F().resolvedOptions().timeZone,s=${JSON.stringify(shapes)},c={};if(!z||z==='UTC')return;new F('en',{timeZone:z});function f(k,e){return(c[k]=c[k]||new F(d.documentElement.lang,Object.assign({timeZone:z},s[k]))).format(new Date(e.dateTime))}function r(){var p;d.querySelectorAll('[data-pb-time]').forEach(function(e){try{var k=e.dataset.pbTime,l=e.dataset.pbLocal,t=e.__pbTime;if(!s[k]&&!l)return;if(!t||t!==e.textContent){t=s[k]?f(k,e):l;if(s[k])e.title=f('date-time',e);e.textContent=e.__pbTime=t}if(k==='day'){e.parentNode.hidden=t===p;p=t}}catch(_){}})}var o=new MutationObserver(r);o.observe(d,{childList:true,subtree:true,characterData:true});d.addEventListener('DOMContentLoaded',function(){r();o.disconnect()})}catch(_){}})(document)`;

const clock = () => new Date();

export interface TimeProps {
  iso: string;
  locale: string;
  /**
   * `age` (the default): the age in words ("3 weeks ago"), with the exact date read after it. Else a date or time in
   * the visitor's zone (`shapes`): `time`, the clock time alone, goes under a heading that names the day. The full
   * date and time, with its zone, is always the `title`.
   */
  format?: 'age' | TimeShape;
  /** The clock for the age, so a test or a story can fix it. */
  now?: Date | undefined;
}

/**
 * A <time> for `iso`. The age depends on the clock, so the server's text can differ from the
 * browser's by a unit; the browser keeps the server's until the next render. A date or a time was put in the
 * visitor's zone by `localTimesScript`: React leaves that text alone as it hydrates (suppressHydrationWarning), then
 * renders again in the same zone. An age also carries the exact date as hidden text, so it is
 * in what assistive technology reads ("3 weeks ago, Nov 3, 2026, 11:30 PM UTC"), which `title` is not;
 * the title stays for a pointer's hover. Browsers write the exact date in their own way too ("Nov 3, 2026 at 11:30 PM
 * UTC" in Safari), which without suppressHydrationWarning has React draw the row that holds it again.
 */
export function Time({ iso, locale, format = 'age', now }: TimeProps) {
  const zone = useTimeZone();
  const title = timeText(iso, 'date-time', locale, zone);
  if (format === 'age')
    return (
      <time dateTime={iso} title={title} suppressHydrationWarning>
        <span suppressHydrationWarning>{ageInWords(iso, now ?? clock(), locale)}</span>
        <Text className="pb-sr" suppressHydrationWarning>
          , {title}
        </Text>
      </time>
    );
  return (
    <time dateTime={iso} title={title} data-pb-time={format} suppressHydrationWarning>
      {timeText(iso, format, locale, zone)}
    </time>
  );
}

/**
 * When a person joined. Some servers send only the day, as its midnight in UTC: that is a calendar date, not a moment,
 * so it shows the same in every zone, with no time. Any other joined time is a `date` like the rest.
 */
export function JoinedDate({ iso, locale }: { iso: string; locale: string }) {
  if (!iso.endsWith('T00:00:00.000Z')) return <Time iso={iso} locale={locale} format="date" />;
  const day = timeText(iso, 'date', locale, 'UTC');
  return (
    <time dateTime={iso.slice(0, 10)} title={day}>
      {day}
    </time>
  );
}

/**
 * The heading of `iso`'s day, before a row of a list in time order. Every row has one, hidden where `previous`, the row
 * before it, is of the same day in the visitor's zone: `localTimesScript` hides and shows the same ones before the
 * page is painted, so no row moves as it hydrates.
 */
export function DayHeading({
  iso,
  previous,
  locale,
  className,
}: {
  iso: string;
  previous: string | undefined;
  locale: string;
  className?: string;
}) {
  const zone = useTimeZone();
  const day = (at: string) => timeText(at, 'day', locale, zone);
  return (
    <Text
      as="h2"
      variant="title"
      size="sm"
      className={className}
      hidden={previous !== undefined && day(previous) === day(iso)}
      suppressHydrationWarning
    >
      <Time iso={iso} locale={locale} format="day" />
    </Text>
  );
}

/** Words about the zone the page's times are in: `utc` in UTC, else `local`, changed with the times themselves. */
export function TimeZoneNote({ utc, local }: { utc: string; local: string }) {
  return (
    <span data-pb-time="zone" data-pb-local={local} suppressHydrationWarning>
      {useTimeZone() === 'UTC' ? utc : local}
    </span>
  );
}
