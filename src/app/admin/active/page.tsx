import { ActiveChats } from "@/components/ActiveChats";
import { activeChats } from "@/lib/admin";

/** The page before stays up until this one is ready. */
export const instant = false;

export default async function ActiveChatsPage() {
  const chats = await activeChats();
  return (
    <>
      <h1 className="text-2xl font-bold">Active chats</h1>
      <ActiveChats at={new Date().getTime()} chats={chats} />
    </>
  );
}
