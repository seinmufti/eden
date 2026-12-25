// Everyone here is a speech bubble with a face.
const INK = "#201c2b";
const PINK = "#ff94bd";
const MINT = "#84e3c4";
const COLORS = [PINK, MINT, "#b9a0ff", "#ffcb52", "#7fc6ff", "#ff957a", "#b9dd62", "#f0a8f0", "#5fd6e0", "#ffb066", "#9fb4ff", "#e8d5b0"];

export function hash(text: string) {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.codePointAt(0)!, 16777619);
  value = Math.imul(value ^ (value >>> 15), 2246822507);
  return (value ^ (value >>> 13)) >>> 0;
}

const round = { fill: "none", stroke: INK, strokeWidth: 5.5, strokeLinecap: "round" } as const;

const EYES = [
  <g key="open" fill={INK}><ellipse cx="-10" cy="-14" rx="5.5" ry="7.2" /><ellipse cx="13" cy="-14" rx="5.5" ry="7.2" /></g>,
  <path key="happy" {...round} d="M-17 -11Q-10 -20 -3 -11M6 -11Q13 -20 20 -11" />,
  <g key="wink"><ellipse cx="-10" cy="-14" rx="5.5" ry="7.2" fill={INK} /><path {...round} d="M6 -13H20" /></g>,
  <g key="aside"><circle cx="-10" cy="-14" r="9.5" fill="#fff" /><circle cx="14" cy="-14" r="9.5" fill="#fff" /><circle cx="-6" cy="-13" r="5" fill={INK} /><circle cx="18" cy="-13" r="5" fill={INK} /></g>,
  <g key="glasses"><circle cx="-10" cy="-13" r="10.5" fill="#fff" /><circle cx="15" cy="-13" r="10.5" fill="#fff" /><path {...round} strokeWidth="4" d="M-20.500 -13a10.500 10.500 0 1 0 21 0a10.500 10.500 0 1 0 -21 0M4.500 -13a10.500 10.500 0 1 0 21 0a10.500 10.500 0 1 0 -21 0M0.500 -13H4.500" /><circle cx="-10" cy="-13" r="4" fill={INK} /><circle cx="15" cy="-13" r="4" fill={INK} /></g>,
  <path key="calm" {...round} d="M-17 -15Q-10 -7 -3 -15M6 -15Q13 -7 20 -15" />,
  <path key="squeezed" {...round} strokeLinejoin="round" d="M-17 -20L-6 -14L-17 -8M20 -20L9 -14L20 -8" />,
  <g key="sleepy" fill={INK}><path d="M-19 -14H-1A9 9 0 0 1 -19 -14ZM5 -14H23A9 9 0 0 1 5 -14Z" /></g>,
  <g key="shades" fill={INK}><path d="M-22 -21H27V-16H25Q24 -4 14.500 -4Q5 -4 4 -16H1Q0 -4 -9.500 -4Q-19 -4 -20 -16H-22Z" /><path d="M-15 -16L-11 -9M9 -16L13 -9" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" /></g>,
  <g key="raised"><ellipse cx="-10" cy="-12" rx="5.500" ry="7.200" fill={INK} /><ellipse cx="13" cy="-12" rx="5.500" ry="7.200" fill={INK} /><path {...round} strokeWidth="4" d="M-17 -24H-4M6 -28Q13 -33 20 -27" /></g>,
];

const MOUTHS = [
  <path key="smile" {...round} d="M-8 5Q1.500 14 11 5" />,
  <path key="hi" fill={INK} d="M-11 3H14A12.500 13.500 0 0 1 -11 3Z" />,
  <ellipse key="oh" fill={INK} cx="2" cy="9" rx="5.500" ry="7" />,
  <path key="smirk" {...round} d="M-5 9Q7 10 13 3" />,
  <path key="grin" fill="#fff" stroke={INK} strokeWidth="4" strokeLinejoin="round" d="M-11 2H15Q14 15 2 15Q-10 15 -11 2Z" />,
  <path key="flat" {...round} d="M-7 8H10" />,
  <path key="wavy" {...round} d="M-10 8Q-6 3 -2 8T6 8T14 8" />,
  <g key="tongue"><path {...round} d="M-9 5Q2 13 13 5" /><path fill="#e8456b" stroke={INK} strokeWidth="3.500" d="M1 9V14A4.500 4.500 0 0 0 10 14V7.500" /></g>,
  <path key="cat" {...round} strokeWidth="4.500" d="M-10 5Q-4 13 2 5Q8 13 14 5" />,
  <g key="tooth"><path {...round} d="M-9 5Q2 13 13 5" /><path fill="#fff" stroke={INK} strokeWidth="2.500" strokeLinejoin="round" d="M-3 9.500H5V16H-3Z" /></g>,
];

// For what sticks out of the bubble, so it can be made to show on dark backgrounds.
const OUTSIDE = "var(--outside, #201c2b)";

// Most people go without.
const EXTRAS = [
  null,
  null,
  null,
  null,
  <g key="blush" fill="#ff5d7e" opacity="0.5"><ellipse cx="-22" cy="1" rx="6" ry="4" /><ellipse cx="26" cy="1" rx="6" ry="4" /></g>,
  <g key="freckles" fill={INK} opacity="0.55"><circle cx="-24" cy="-1" r="1.800" /><circle cx="-18" cy="1" r="1.800" /><circle cx="-23" cy="4" r="1.800" /><circle cx="22" cy="1" r="1.800" /><circle cx="28" cy="-1" r="1.800" /><circle cx="27" cy="4" r="1.800" /></g>,
  <g key="headphones" fill={OUTSIDE}><path {...round} stroke={OUTSIDE} d="M-37 -10A39 36 0 0 1 41 -10" /><rect x="-45" y="-16" width="12" height="22" rx="5.500" /><rect x="36" y="-16" width="12" height="22" rx="5.500" /></g>,
  <path key="hair" {...round} stroke={OUTSIDE} strokeWidth="5" d="M-5 -43Q-7 -34 -1 -31M4 -44Q2 -36 7 -32" />,
];

/** The colour of someone's face. */
export const faceColor = (name: string) => COLORS[hash(name.trim().toLowerCase()) % COLORS.length];

/** The bubble face that belongs to a nickname. The same name always gets the same one.
 * `left` turns it to look the other way. */
export function Face({ name, className = "", left = false }: { name: string; className?: string; left?: boolean }) {
  const seed = hash(name.trim().toLowerCase());
  const color = faceColor(name);
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" className={`shrink-0 ${className}`}>
      <g transform={left ? "scale(-1 1)" : undefined}>
        <circle cx="2" cy="-4" r="41" fill={color} />
        <path d="M-32 10L-41 40L-10 30Z" fill={color} stroke={color} strokeWidth="10" strokeLinejoin="round" />
        {EYES[(seed >>> 5) % EYES.length]}
        {MOUTHS[(seed >>> 11) % MOUTHS.length]}
        {EXTRAS[(seed >>> 17) % EXTRAS.length]}
      </g>
    </svg>
  );
}

/** Two strangers passing by. `bare` leaves out the dark tile, for dark backgrounds. */
export function Logo({ bare = false, className = "" }: { bare?: boolean; className?: string }) {
  return (
    <svg viewBox={bare ? "-37 -37 74 74" : "-46 -46 92 92"} aria-hidden="true" className={`shrink-0 ${className}`}>
      {!bare && <rect x="-46" y="-46" width="92" height="92" rx="21" fill={INK} />}
      <g fill={MINT} stroke={MINT} strokeWidth="5" strokeLinejoin="round">
        <circle cx="-12.5" cy="-12" r="20" stroke="none" />
        <path d="M-28.5 -4.5L-33 9.500L-18 4.500Z" />
      </g>
      <g fill={PINK} stroke={PINK} strokeWidth="5" strokeLinejoin="round">
        <circle cx="12.5" cy="12" r="20" stroke="none" />
        <path d="M28.500 19.500L33 33.500L18 28.500Z" />
      </g>
      <g fill={INK}>
        <ellipse cx="-13" cy="-17.500" rx="2.900" ry="3.700" />
        <ellipse cx="-2.500" cy="-17.500" rx="2.900" ry="3.700" />
        <ellipse cx="2.500" cy="7" rx="2.900" ry="3.700" />
        <ellipse cx="13" cy="7" rx="2.900" ry="3.700" />
        <path d="M1.500 14.500H14A6.250 7 0 0 1 1.500 14.500Z" />
      </g>
      <path d="M-12.500 -10.200Q-7.750 -5.500 -3 -10.200" fill="none" stroke={INK} strokeWidth="2.900" strokeLinecap="round" />
    </svg>
  );
}

/** The logo with the name. Size it with the text size. */
export function Wordmark({ bare, className = "" }: { bare?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[0.28em] leading-none font-black tracking-tight ${className}`}>
      <Logo bare={bare} className="size-[1.25em]" />
      <span className="pt-[0.12em]">Stroll</span>
    </span>
  );
}

// These carry white text.
const ROOM_COLORS = ["#a8246b", "#0b6e58", "#5f3aa8", "#a63d2f", "#22607f", "#3c3654"];
const KNOWN_ROOMS = ["Now Playing", "Game Table", "Big Questions", "The Porch", "Language Swap", "Night Owls"];

export function roomColor(name: string) {
  const known = KNOWN_ROOMS.indexOf(name);
  return ROOM_COLORS[known >= 0 ? known : hash(name) % ROOM_COLORS.length];
}

/** One block per place in a room, filled in as people arrive. */
export function Places({ people, limit, className = "" }: { people: number; limit: number; className?: string }) {
  return (
    <span aria-hidden="true" className={`flex gap-[3px] ${className}`}>
      {Array.from({ length: limit }, (_, i) => (
        <span key={i} className={`flex-1 rounded-[2px] bg-white transition-opacity ${i < people ? "" : "opacity-25"}`} />
      ))}
    </span>
  );
}
