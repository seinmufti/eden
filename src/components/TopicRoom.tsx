import Link from "next/link";
import { RoomView, type Accounts } from "./RoomView";

export function TopicRoom({
  id,
  name,
  limit,
  me,
  voice,
  accounts,
}: {
  id: string;
  name: string;
  limit: number;
  me: string;
  voice: boolean;
  accounts: Accounts;
}) {
  return (
    <RoomView
      roomId={id}
      kind="public"
      me={me}
      voice={voice}
      accounts={accounts}
      title={name}
      limit={limit}
      start={
        <Link href="/" className="flex h-10 items-center rounded-full border border-edge px-4 text-sm font-semibold hover:bg-edge">
          All rooms
        </Link>
      }
    />
  );
}
