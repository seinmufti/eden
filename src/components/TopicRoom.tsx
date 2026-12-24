"use client";

import Link from "next/link";
import { useMyChannel } from "@/lib/useMyChannel";
import { RoomView } from "./RoomView";

export function TopicRoom({ id, name, topic, me }: { id: string; name: string; topic: string | null; me: string }) {
  useMyChannel(me);
  return (
    <RoomView
      roomId={id}
      kind="public"
      me={me}
      voice
      title={name}
      subtitle={topic ?? undefined}
      start={
        <Link href="/" className="flex h-11 items-center rounded-lg border border-edge px-4 font-semibold hover:bg-edge">
          All rooms
        </Link>
      }
    />
  );
}
