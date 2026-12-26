import { Empty, Panel } from "@/components/Panel";
import { Transcript } from "@/components/Transcript";
import { activeChats } from "@/lib/admin";
import { chatTitle, when } from "@/lib/chat-report";

/** The page before stays up until this one is ready. */
export const instant = false;

export default async function ActiveChatsPage() {
  const chats = await activeChats();
  return (
    <>
      <h1 className="text-2xl font-bold">Active chats</h1>
      {chats.length === 0 && (
        <div className="rounded-lg border border-curb bg-paper">
          <Empty>Nobody is chatting right now.</Empty>
        </div>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {chats.map((chat) => (
          <Panel key={chat.id} title={chatTitle(chat)}>
            <p className="border-b border-curb px-4 py-2 text-sm text-muted">
              {chat.mode === "voice" ? "Voice" : "Text"}, since {when(chat.began_at)}
            </p>
            <Transcript chat={chat} />
          </Panel>
        ))}
      </div>
    </>
  );
}
