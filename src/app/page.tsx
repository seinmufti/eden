import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { BlockedPeople } from "@/components/BlockedPeople";
import { EntryForm } from "@/components/EntryForm";
import { missingEnv } from "@/lib/env";
import type { Person } from "@/lib/types";
import { getVisitor } from "@/lib/visitor";

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 px-6 py-16">
      <h1 className="font-display text-4xl font-semibold">{title}</h1>
      {children}
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<main aria-busy="true" className="flex-1" />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  await connection();

  const missing = missingEnv();
  if (missing.length) {
    return (
      <Notice title="Eden isn't set up yet">
        <p className="text-mist">
          {process.env.NODE_ENV === "development"
            ? "Copy .env.example to .env.local and fill in:"
            : "Check back soon."}
        </p>
        {process.env.NODE_ENV === "development" && (
          <ul className="flex flex-col gap-1 font-mono text-sm">
            {missing.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        )}
      </Notice>
    );
  }

  const { supabase, id, status } = await getVisitor();

  if (status?.ban) {
    const until = status.ban.expires_at;
    return (
      <Notice title="You're banned from Eden">
        <p>{status.ban.reason}</p>
        <p className="text-mist">
          {until
            ? `This ends on ${new Date(until).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" })} UTC.`
            : "This ban is permanent."}
        </p>
      </Notice>
    );
  }

  if (!status) {
    return (
      <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-12 px-6 py-16 md:grid-cols-2 md:gap-20">
        <div className="flex flex-col gap-5">
          <h1 className="font-display text-7xl font-semibold tracking-tight md:text-8xl">Eden</h1>
          <p className="max-w-sm text-xl text-mist">
            Meet someone new. Drop into a room or get paired with a stranger, by voice or text.
          </p>
        </div>
        <div className="rounded-2xl bg-bed p-6 sm:p-8">
          <EntryForm signedIn={id !== null} />
        </div>
      </main>
    );
  }

  const [{ data, error }, { data: blocks }] = await Promise.all([
    supabase.rpc("list_rooms"),
    supabase.rpc("my_blocks"),
  ]);
  if (error) throw new Error(`Loading rooms failed: ${error.message}`);
  const rooms = data as { id: string; name: string; topic: string | null; people: number }[];
  const blocked = (blocks ?? []) as Person[];

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-12 px-6 py-12">
      <div className="flex flex-col gap-6">
        <p className="text-lg break-words text-mist">
          Hi, {status.nickname}.
          {status.is_admin && (
            <>
              {" "}
              <Link href="/admin" className="text-petal underline">
                Review reports
              </Link>
            </>
          )}
        </p>
        <Link
          href="/meet"
          className="rounded-2xl bg-bloom px-8 py-10 font-display text-4xl font-semibold text-soil transition-colors hover:bg-bloom-bright sm:text-5xl"
        >
          Meet someone
        </Link>
      </div>
      <section className="flex flex-col gap-2">
        <h1 className="font-display text-2xl font-semibold">Rooms</h1>
        <ul className="divide-y divide-edge">
          {rooms.map((room) => (
            <li key={room.id}>
              <Link href={`/room/${room.id}`} className="group flex items-center justify-between gap-6 py-4">
                <span className="min-w-0">
                  <span className="block font-medium group-hover:underline">{room.name}</span>
                  <span className="block text-mist">{room.topic}</span>
                </span>
                <span className={room.people ? "shrink-0" : "shrink-0 text-mist"}>
                  {room.people ? `${room.people} here` : "Empty"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {blocked.length > 0 && <BlockedPeople people={blocked} />}
    </main>
  );
}
