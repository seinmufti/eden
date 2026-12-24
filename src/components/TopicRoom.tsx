import Link from "next/link";
import { RoomView } from "./RoomView";

export function TopicRoom({
  id,
  name,
  me,
  voice,
}: {
  id: string;
  name: string;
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
      start={
        <Link href="/" className="flex h-11 items-center rounded-lg border border-edge px-4 font-semibold hover:bg-edge">
          All rooms
        </Link>
      }
    />
  );
}
