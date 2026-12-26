import type { Person } from "@/lib/types";
import { Face } from "./Faces";

export function FriendRequests({
  requests,
  onAnswer,
}: {
  requests: Person[];
  onAnswer: (person: Person, accept: boolean) => void;
}) {
  if (requests.length === 0) return null;
  return (
    <ul aria-label="Friend requests" className="flex flex-col gap-2">
      {requests.map((person) => (
        <li key={person.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-night px-3 py-2 text-sm text-white">
          <Face name={person.nickname} className="size-7" />
          <p className="min-w-0 flex-1 basis-32 break-words">
            <strong>{person.nickname}</strong> wants to be friends
          </p>
          <div className="flex gap-2">
            <button onClick={() => onAnswer(person, true)} className="h-9 rounded-lg bg-white px-4 font-semibold text-ink">
              Accept
            </button>
            <button onClick={() => onAnswer(person, false)} className="h-9 rounded-lg px-3 font-semibold hover:bg-white/15">
              Decline
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
