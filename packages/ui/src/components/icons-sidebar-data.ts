import type { SidebarIconName } from '@feddit-core/schema/sidebar-icons';
import type { SidebarGlyphData } from './sidebar-glyph.tsx';
import * as house from 'lucide-react/icons/house';
import * as userCheck from 'lucide-react/icons/user-check';
import * as mapPin from 'lucide-react/icons/map-pin';
import * as shield from 'lucide-react/icons/shield';
import * as bookmark from 'lucide-react/icons/bookmark';
import * as users from 'lucide-react/icons/users';
import * as userRound from 'lucide-react/icons/user-round';
import * as compass from 'lucide-react/icons/compass';
import * as search from 'lucide-react/icons/search';
import * as inbox from 'lucide-react/icons/inbox';
import * as star from 'lucide-react/icons/star';
import * as heart from 'lucide-react/icons/heart';
import * as handHeart from 'lucide-react/icons/hand-heart';
import * as heartHandshake from 'lucide-react/icons/heart-handshake';
import * as handshake from 'lucide-react/icons/handshake';
import * as info from 'lucide-react/icons/info';
import * as circleHelp from 'lucide-react/icons/circle-question-mark';
import * as lifeBuoy from 'lucide-react/icons/life-buoy';
import * as lock from 'lucide-react/icons/lock';
import * as fileText from 'lucide-react/icons/file-text';
import * as scale from 'lucide-react/icons/scale';
import * as shieldCheck from 'lucide-react/icons/shield-check';
import * as clipboardList from 'lucide-react/icons/clipboard-list';
import * as network from 'lucide-react/icons/network';
import * as flag from 'lucide-react/icons/flag';
import * as vote from 'lucide-react/icons/vote';
import * as bookOpen from 'lucide-react/icons/book-open';
import * as book from 'lucide-react/icons/book';
import * as library from 'lucide-react/icons/library';
import * as newspaper from 'lucide-react/icons/newspaper';
import * as scrollText from 'lucide-react/icons/scroll-text';
import * as notebookPen from 'lucide-react/icons/notebook-pen';
import * as rss from 'lucide-react/icons/rss';
import * as link from 'lucide-react/icons/link';
import * as externalLink from 'lucide-react/icons/external-link';
import * as archive from 'lucide-react/icons/archive';
import * as mail from 'lucide-react/icons/mail';
import * as messageSquare from 'lucide-react/icons/message-square';
import * as messagesSquare from 'lucide-react/icons/messages-square';
import * as atSign from 'lucide-react/icons/at-sign';
import * as bell from 'lucide-react/icons/bell';
import * as megaphone from 'lucide-react/icons/megaphone';
import * as calendar from 'lucide-react/icons/calendar';
import * as calendarDays from 'lucide-react/icons/calendar-days';
import * as clock from 'lucide-react/icons/clock';
import * as trendingUp from 'lucide-react/icons/trending-up';
import * as sparkles from 'lucide-react/icons/sparkles';
import * as flame from 'lucide-react/icons/flame';
import * as trophy from 'lucide-react/icons/trophy';
import * as award from 'lucide-react/icons/award';
import * as rocket from 'lucide-react/icons/rocket';
import * as zap from 'lucide-react/icons/zap';
import * as lightbulb from 'lucide-react/icons/lightbulb';
import * as partyPopper from 'lucide-react/icons/party-popper';
import * as gift from 'lucide-react/icons/gift';
import * as ticket from 'lucide-react/icons/ticket';
import * as image from 'lucide-react/icons/image';
import * as camera from 'lucide-react/icons/camera';
import * as film from 'lucide-react/icons/film';
import * as video from 'lucide-react/icons/video';
import * as music from 'lucide-react/icons/eighth-notes';
import * as headphones from 'lucide-react/icons/headphones';
import * as mic from 'lucide-react/icons/mic';
import * as podcast from 'lucide-react/icons/mic-signal';
import * as palette from 'lucide-react/icons/palette';
import * as penTool from 'lucide-react/icons/pen-tool';
import * as code from 'lucide-react/icons/code';
import * as terminal from 'lucide-react/icons/terminal';
import * as database from 'lucide-react/icons/database';
import * as wrench from 'lucide-react/icons/wrench';
import * as settings from 'lucide-react/icons/settings';
import * as coffee from 'lucide-react/icons/coffee';
import * as utensils from 'lucide-react/icons/utensils';
import * as gamepad2 from 'lucide-react/icons/gamepad-2';
import * as dumbbell from 'lucide-react/icons/dumbbell';
import * as bike from 'lucide-react/icons/person-cycling';
import * as heartPulse from 'lucide-react/icons/heart-pulse';
import * as pawPrint from 'lucide-react/icons/paw-print';
import * as dog from 'lucide-react/icons/dog';
import * as cat from 'lucide-react/icons/cat';
import * as graduationCap from 'lucide-react/icons/graduation-cap';
import * as school from 'lucide-react/icons/school';
import * as briefcase from 'lucide-react/icons/briefcase';
import * as store from 'lucide-react/icons/store';
import * as shoppingBag from 'lucide-react/icons/shopping-bag';
import * as circleDollarSign from 'lucide-react/icons/circle-dollar-sign';
import * as globe from 'lucide-react/icons/globe';
import * as map from 'lucide-react/icons/map';
import * as landmark from 'lucide-react/icons/landmark';
import * as building2 from 'lucide-react/icons/building-complex';
import * as plane from 'lucide-react/icons/plane';
import * as car from 'lucide-react/icons/car';
import * as sprout from 'lucide-react/icons/sprout';
import * as leaf from 'lucide-react/icons/leaf';
import * as trees from 'lucide-react/icons/trees';
import * as mountain from 'lucide-react/icons/mountain';
import * as waves from 'lucide-react/icons/waves-horizontal';
import * as sun from 'lucide-react/icons/sun';
import * as moon from 'lucide-react/icons/moon';
import * as cloud from 'lucide-react/icons/cloud';

// The sidebar icons (schema sidebar-icons.ts) as Lucide's own data for each: its name, aliases and elements, the
// object lucide-react builds the icon's component from. Read on the server (web shell/data.ts sends the few a viewer's
// sidebar uses) and by the editor's lazily loaded picker (icons-sidebar.tsx); never imported by a public page's bundle.

/** A module of lucide-react/icons/<name>: its component, and the data it is built from (untyped there). */
function dataOf(module: object): SidebarGlyphData {
  if (!('__iconData' in module)) throw new TypeError('not a Lucide icon module');
  const { name, aliases, node } = module.__iconData as SidebarGlyphData;
  return { name, ...(aliases && { aliases }), node: node.map(([tag, { key: _key, ...attributes }]) => [tag, attributes]) };
}

const modules: Record<SidebarIconName, object> = {
  house: house,
  'user-check': userCheck,
  'map-pin': mapPin,
  shield: shield,
  bookmark: bookmark,
  users: users,
  'user-round': userRound,
  compass: compass,
  search: search,
  inbox: inbox,
  star: star,
  heart: heart,
  'hand-heart': handHeart,
  'heart-handshake': heartHandshake,
  handshake: handshake,
  info: info,
  'circle-help': circleHelp,
  'life-buoy': lifeBuoy,
  lock: lock,
  'file-text': fileText,
  scale: scale,
  'shield-check': shieldCheck,
  'clipboard-list': clipboardList,
  network: network,
  flag: flag,
  vote: vote,
  'book-open': bookOpen,
  book: book,
  library: library,
  newspaper: newspaper,
  'scroll-text': scrollText,
  'notebook-pen': notebookPen,
  rss: rss,
  link: link,
  'external-link': externalLink,
  archive: archive,
  mail: mail,
  'message-square': messageSquare,
  'messages-square': messagesSquare,
  'at-sign': atSign,
  bell: bell,
  megaphone: megaphone,
  calendar: calendar,
  'calendar-days': calendarDays,
  clock: clock,
  'trending-up': trendingUp,
  sparkles: sparkles,
  flame: flame,
  trophy: trophy,
  award: award,
  rocket: rocket,
  zap: zap,
  lightbulb: lightbulb,
  'party-popper': partyPopper,
  gift: gift,
  ticket: ticket,
  image: image,
  camera: camera,
  film: film,
  video: video,
  music: music,
  headphones: headphones,
  mic: mic,
  podcast: podcast,
  palette: palette,
  'pen-tool': penTool,
  code: code,
  terminal: terminal,
  database: database,
  wrench: wrench,
  settings: settings,
  coffee: coffee,
  utensils: utensils,
  'gamepad-2': gamepad2,
  dumbbell: dumbbell,
  bike: bike,
  'heart-pulse': heartPulse,
  'paw-print': pawPrint,
  dog: dog,
  cat: cat,
  'graduation-cap': graduationCap,
  school: school,
  briefcase: briefcase,
  store: store,
  'shopping-bag': shoppingBag,
  'circle-dollar-sign': circleDollarSign,
  globe: globe,
  map: map,
  landmark: landmark,
  'building-2': building2,
  plane: plane,
  car: car,
  sprout: sprout,
  leaf: leaf,
  trees: trees,
  mountain: mountain,
  waves: waves,
  sun: sun,
  moon: moon,
  cloud: cloud,
};

/** Each sidebar icon's Lucide data, by name. */
export const sidebarIconData = Object.fromEntries(Object.entries(modules).map(([name, module]) => [name, dataOf(module)])) as Record<
  SidebarIconName,
  SidebarGlyphData
>;
