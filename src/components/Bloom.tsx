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
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" className={`shrink-0 ${className}`}>
      <Flower name={name} tone={tone} />
    </svg>
  );
}

function Flower({ name, tone }: { name: string; tone?: number }) {
  const seed = hash(name.trim().toLowerCase());
  const color = tone ?? seed % COLORS.length;
  const center = (color + 1 + ((seed >>> 4) % (COLORS.length - 1))) % COLORS.length;
  const petal = PETALS[(seed >>> 8) % PETALS.length];
  const count = 5 + ((seed >>> 12) % 5);
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <path key={i} d={petal} fill={COLORS[color]} transform={`rotate(${(360 / count) * i})`} />
      ))}
      <circle r={9 + ((seed >>> 16) % 5)} fill={COLORS[center]} stroke="#0f2419" strokeWidth="3" />
    </>
  );
}

const LEG = "M0 0V46";
const SHOE = "M-6 42H6C7 48 21 47 21 56H-6Z";

/**
 * Someone's flower out for a walk. Legs take the text colour. `walking` keeps
 * them moving; otherwise they stand mid-step and walk when the `group` around
 * them is hovered. `flip` makes them walk to the left.
 */
export function Stroller({
  name,
  tone,
  shoes = "#ff7d5c",
  walking = false,
  flip = false,
  className = "",
}: {
  name: string;
  tone?: number;
  shoes?: string;
  walking?: boolean;
  flip?: boolean;
  className?: string;
}) {
  const leg = (pose: string, x: number) => (
    <g transform={`translate(${x} 26)`}>
      <g className={pose}>
        <path d={LEG} stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
        <path d={SHOE} fill={shoes} />
      </g>
    </g>
  );
  return (
    <svg viewBox="-56 -56 112 142" aria-hidden="true" className={`shrink-0 overflow-visible ${className}`}>
      <g transform={flip ? "scale(-1 1)" : undefined}>
        {leg(walking ? "animate-step" : "-rotate-[24deg] group-hover:animate-step", 5)}
        {leg(walking ? "animate-step-back" : "rotate-[24deg] group-hover:animate-step-back", -5)}
        <g className={walking ? "animate-bob" : "group-hover:animate-bob"}>
          <Flower name={name} tone={tone} />
        </g>
      </g>
    </svg>
  );
}

/** The name, with its last two letters out for a walk. */
export function Wordmark({ className = "" }: { className?: string }) {
  const leg = (pose: string) => (
    <span className={`relative inline-block origin-top leading-[1.2] ${pose}`}>
      l
      <svg viewBox="-6 42 27 14" className="absolute top-[0.88em] left-[0.02em] w-[0.36em] overflow-visible text-petal">
        <path d={SHOE} fill="currentColor" />
      </svg>
    </span>
  );
  return (
    <span className={`inline-block font-display font-extrabold tracking-tight ${className}`}>
      <span className="sr-only">Stroll</span>
      <span aria-hidden="true" className="whitespace-nowrap">
        Stro
        <span className="inline-block w-[0.03em]" />
        {leg("")}
        <span className="inline-block w-[0.11em]" />
        {leg("-rotate-[14deg]")}
        <span className="inline-block w-[0.3em]" />
      </span>
    </span>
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
