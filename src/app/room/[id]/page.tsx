import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TopicRoom } from "@/components/TopicRoom";
import { callAs } from "@/lib/db";
import { accountsFor } from "@/lib/email";
import { voiceIsSetUp } from "@/lib/livekit";
import { HIDDEN } from "@/lib/site";
import type { RoomSummary } from "@/lib/types";
import { requireVisitor } from "@/lib/visitor";

export const metadata = HIDDEN;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default function RoomPage({ params }: PageProps<"/room/[id]">) {
  return (
    <Suspense fallback={<main aria-busy="true" className="flex-1" />}>
      <Room params={params} />
    </Suspense>
  );
}

async function Room({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { id: me, status } = await requireVisitor();
  if (!UUID.test(id)) notFound();
  const room = (await callAs<RoomSummary[]>(me, "list_rooms")).find((r) => r.id === id);
  if (!room || (room.voice && !voiceIsSetUp())) notFound();
  return (
    <TopicRoom
      key={room.id}
      id={room.id}
      name={room.name}
      me={me}
      nickname={status.nickname}
      voice={room.voice}
      accounts={accountsFor(status)}
    />
  );
}
