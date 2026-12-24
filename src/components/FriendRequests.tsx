import type { Person } from "@/lib/types";
import { Bloom } from "./Bloom";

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
        <li key={person.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-petal px-3 py-2 text-sm text-soil">
          <Bloom name={person.nickname} className="size-7" />
          <p className="min-w-0 flex-1 break-words">
            <strong>{person.nickname}</strong> wants to be friends
          </p>
          <div className="flex gap-2">
            <button onClick={() => onAnswer(person, true)} className="h-9 rounded-full bg-soil px-4 font-semibold text-petal">
              Accept
            </button>
            <button onClick={() => onAnswer(person, false)} className="h-9 rounded-full px-3 font-semibold hover:bg-black/10">
              Decline
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
