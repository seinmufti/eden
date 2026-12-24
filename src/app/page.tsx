import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { EntryForm } from "@/components/EntryForm";
import { missingEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

type Status = {
  nickname: string;
  is_admin: boolean;
  ban: { reason: string; expires_at: string | null } | null;
};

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

  const supabase = await createClient();
  const { data: session } = await supabase.auth.getClaims();
  const signedIn = Boolean(session?.claims);

  let status: Status | null = null;
  if (signedIn) {
    const { data, error } = await supabase.rpc("my_status");
    if (error) throw new Error(`my_status failed: ${error.message}`);
    status = data;
  }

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
          <EntryForm signedIn={signedIn} />
        </div>
      </main>
    );
  }

  const { data: rooms, error } = await supabase
    .from("rooms")
    .select("id, name, topic")
    .eq("kind", "public")
    .order("created_at")
    .order("name");
  if (error) throw new Error(`Loading rooms failed: ${error.message}`);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-6 py-16">
      <h1 className="font-display text-4xl font-semibold break-words">Welcome, {status.nickname}</h1>
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-2xl font-semibold">Rooms</h2>
        <ul className="divide-y divide-edge">
          {rooms.map((room) => (
            <li key={room.id} className="py-4">
              <p className="font-medium">{room.name}</p>
              <p className="text-mist">{room.topic}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
