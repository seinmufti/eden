import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TopicRoom } from "@/components/TopicRoom";
import { requireVisitor } from "@/lib/visitor";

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
  const { supabase, id: me } = await requireVisitor();
  if (!UUID.test(id)) notFound();
  const { data, error } = await supabase.rpc("list_rooms");
  if (error) throw new Error(`Loading rooms failed: ${error.message}`);
  const room = (data as { id: string; name: string; topic: string | null }[]).find((r) => r.id === id);
  if (!room) notFound();
  return <TopicRoom key={room.id} id={room.id} name={room.name} topic={room.topic} me={me} />;
}
