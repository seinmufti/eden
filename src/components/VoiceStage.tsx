import type { Person } from "@/lib/types";
import { Face, faceColor } from "./Faces";

export type Speaker = Person & { muted: boolean; speaking: boolean };

/** Fewer people, bigger tiles. Phones always get small ones. */
const tileWidth = (count: number) =>
  count === 1
    ? "sm:w-[min(34rem,90%,70svh)]"
    : count <= 4
      ? count === 2
        ? "sm:w-[min(30rem,46%,60svh)]"
        : "sm:w-[min(30rem,46%,40svh)]"
      : count <= 6
        ? "sm:w-[min(22rem,31%,38svh)]"
        : "sm:w-[min(31%,34svh)] lg:w-[min(17rem,23%,34svh)]";

/** Everyone in a topic room, shown large. `speakers` is null until we are in voice ourselves. */
export function VoiceStage({
  people,
  speakers,
  me,
  hidden,
  onPerson,
}: {
  people: Person[];
  speakers: Speaker[] | null;
  me: string;
  hidden: ReadonlySet<string>;
  onPerson: (person: Person) => void;
}) {
  const inVoice = new Map(speakers?.map((speaker) => [speaker.id, speaker]));
  // Voice can notice someone a moment before the room does.
  const everyone = [...people, ...(speakers ?? []).filter(({ id }) => !people.some((person) => person.id === id))];

  function status(id: string) {
    if (hidden.has(id)) return "blocked";
    if (!speakers) return null;
    const speaker = inVoice.get(id);
    if (!speaker) return "not connected";
    return speaker.muted ? "listening" : speaker.speaking ? "speaking" : "mic on";
  }

  return (
    <section aria-label="People here" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pt-3 [--outside:#fff] sm:px-6 sm:pt-5 short:sm:pt-3">
      <h2 className="text-sm font-semibold text-white/80 sm:text-base">
        {people.length === 1 ? "Just you here" : `${people.length} here`}
      </h2>
      <ul className="my-auto flex flex-wrap justify-center gap-2 py-3 sm:gap-4 short:sm:gap-2">
        {everyone.map((person) => {
          const now = status(person.id);
          const color = faceColor(person.nickname);
          const speaking = now === "speaking";
          const away = now === "blocked" || now === "not connected";
          return (
            <li key={person.id} className={`w-24 short:sm:w-20 ${tileWidth(everyone.length)}`}>
              <button
                disabled={person.id === me}
                onClick={() => onPerson(person)}
                className={`flex w-full flex-col items-center justify-center gap-1 rounded-2xl p-1 transition-shadow enabled:hover:bg-night-soft sm:aspect-[4/3] sm:bg-white/8 sm:p-3 short:sm:aspect-auto short:sm:bg-transparent short:sm:p-1`}
                style={speaking ? { boxShadow: `0 0 0 4px ${color}, 0 0 2rem ${color}99` } : undefined}
              >
                <Face
                  name={person.nickname}
                  className={`size-18 sm:aspect-square sm:h-[38%] sm:max-h-28 sm:w-auto short:sm:size-11 ${away ? "opacity-40" : ""}`}
                />
                <span className="flex max-w-full flex-col items-center leading-tight">
                  <span className="max-w-full truncate text-sm font-semibold lg:text-base short:sm:text-sm">
                    {person.id === me ? "You" : person.nickname}
                  </span>{" "}
                  {/* "mic on" is only read aloud. It keeps its space, so nothing moves when someone speaks. */}
                  {now && <span className={`shrink-0 text-[0.7rem] text-white/70 lg:text-sm short:sm:text-xs ${now === "mic on" ? "opacity-0" : ""}`}>{now}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
