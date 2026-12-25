// Everyone here is a speech bubble with a face.
const INK = "#201c2b";
const PINK = "#ff94bd";
const MINT = "#84e3c4";
const COLORS = [PINK, MINT, "#b9a0ff", "#ffcb52", "#7fc6ff", "#ff957a", "#b9dd62", "#f0a8f0"];

function hash(text: string) {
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
];

const MOUTHS = [
  <path key="smile" {...round} d="M-8 5Q1.500 14 11 5" />,
  <path key="hi" fill={INK} d="M-11 3H14A12.500 13.500 0 0 1 -11 3Z" />,
  <ellipse key="oh" fill={INK} cx="2" cy="9" rx="5.500" ry="7" />,
  <path key="smirk" {...round} d="M-5 9Q7 10 13 3" />,
  <path key="grin" fill="#fff" stroke={INK} strokeWidth="4" strokeLinejoin="round" d="M-11 2H15Q14 15 2 15Q-10 15 -11 2Z" />,
];

/** The bubble face that belongs to a nickname. The same name always gets the same one.
 * `left` turns it to look the other way. */
export function Face({ name, className = "", left = false }: { name: string; className?: string; left?: boolean }) {
  const seed = hash(name.trim().toLowerCase());
  const color = COLORS[seed % COLORS.length];
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" className={`shrink-0 ${className}`}>
      <g transform={left ? "scale(-1 1)" : undefined}>
        <circle cx="2" cy="-4" r="41" fill={color} />
        <path d="M-32 10L-41 40L-10 30Z" fill={color} stroke={color} strokeWidth="10" strokeLinejoin="round" />
        {EYES[(seed >>> 4) % EYES.length]}
        {MOUTHS[(seed >>> 8) % MOUTHS.length]}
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
