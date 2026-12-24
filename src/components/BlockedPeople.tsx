"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/lib/call";
import type { Person } from "@/lib/types";

export function BlockedPeople({ people }: { people: Person[] }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  async function unblock(id: string) {
    const { error } = await call("unblock_person", { user: id });
    setFailed(Boolean(error));
    if (!error) router.refresh();
  }

  return (
    <details>
      <summary className="cursor-pointer text-mist">Blocked people ({people.length})</summary>
      <ul className="mt-3 flex flex-col gap-2">
        {people.map((person) => (
          <li key={person.id} className="flex items-center justify-between gap-4">
            <span className="min-w-0 truncate">{person.nickname}</span>
            <button onClick={() => unblock(person.id)} className="h-10 rounded-full border border-edge px-4 hover:bg-edge">
              Unblock
            </button>
          </li>
        ))}
      </ul>
      {failed && (
        <p role="alert" className="mt-2 text-alert">
          That didn&apos;t work. Try again in a moment.
        </p>
      )}
    </details>
  );
}
