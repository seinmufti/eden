import Link from "next/link";
import { RoomView } from "./RoomView";

export function TopicRoom({
  id,
  name,
  topic,
  me,
  voice,
}: {
  id: string;
  name: string;
  topic: string | null;
  me: string;
  voice: boolean;
}) {
  return (
    <RoomView
      roomId={id}
      kind="public"
      me={me}
      voice={voice}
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
