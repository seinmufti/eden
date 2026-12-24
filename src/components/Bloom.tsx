const COLORS = ["#ff7d5c", "#ffc83d", "#cbb0ff", "#ff9fce", "#86d3ff", "#c0e85a"];

/** Half a petal's outline, mirrored to make the whole. The base sits at 0,0. */
const PETALS = [
  "M0 0C-15 -10 -17 -46 0 -46C17 -46 15 -10 0 0Z", // round
  "M0 0C-20 -14 -11 -34 0 -48C11 -34 20 -14 0 0Z", // pointed
  "M0 0C-15 -12 -19 -44 -8 -46C-3 -47 0 -42 0 -40C0 -42 3 -47 8 -46C19 -44 15 -12 0 0Z", // notched
];

function hash(text: string) {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.codePointAt(0)!, 16777619);
  value = Math.imul(value ^ (value >>> 15), 2246822507);
  return (value ^ (value >>> 13)) >>> 0;
}

/** The flower that belongs to a nickname. The same name always grows the same one.
 * `tone` overrides the colour, for decoration. */
export function Bloom({ name, className = "", tone }: { name: string; className?: string; tone?: number }) {
  const seed = hash(name.trim().toLowerCase());
  const color = tone ?? seed % COLORS.length;
  const center = (color + 1 + ((seed >>> 4) % (COLORS.length - 1))) % COLORS.length;
  const petal = PETALS[(seed >>> 8) % PETALS.length];
  const count = 5 + ((seed >>> 12) % 5);
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" className={`shrink-0 ${className}`}>
      {Array.from({ length: count }, (_, i) => (
        <path key={i} d={petal} fill={COLORS[color]} transform={`rotate(${(360 / count) * i})`} />
      ))}
      <circle r={9 + ((seed >>> 16) % 5)} fill={COLORS[center]} stroke="#0f2419" strokeWidth="3" />
    </svg>
  );
}

const ROOM_COLORS: Record<string, string> = {
  "Big Questions": "#cbb0ff",
  "Game Table": "#c0e85a",
  "Language Swap": "#86d3ff",
  "Night Owls": "#ffc83d",
  "Now Playing": "#ff9fce",
  "The Porch": "#ff8e70",
};

export const roomColor = (name: string) => ROOM_COLORS[name] ?? COLORS[hash(name) % COLORS.length];

/** A room as a flower with one petal per place, filled in as people arrive. */
export function RoomFlower({ people, limit, className = "" }: { people: number; limit: number; className?: string }) {
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" className={`shrink-0 ${className}`}>
      {Array.from({ length: limit }, (_, i) => (
        <ellipse
          key={i}
          cy="-32"
          rx="8"
          ry="16"
          fill="currentColor"
          opacity={i < people ? 1 : 0.18}
          transform={`rotate(${(360 / limit) * i})`}
        />
      ))}
      <circle r="9" fill="currentColor" opacity={people ? 1 : 0.18} />
    </svg>
  );
}
