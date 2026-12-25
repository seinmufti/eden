import Link from "next/link";
import { RoomView, type Accounts } from "./RoomView";

export function TopicRoom({
  id,
  name,
  me,
  voice,
  accounts,
}: {
  id: string;
  name: string;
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
      start={
        <Link href="/" className="flex h-10 items-center rounded-lg border border-line px-4 text-sm font-semibold hover:bg-curb">
          All rooms
        </Link>
      }
    />
  );
}
