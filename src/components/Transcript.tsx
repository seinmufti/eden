import type { MatchChat } from "@/lib/types";
import { Empty } from "./Panel";

/** What was written in a 1-on-1 chat, and how it ended. An active one fills its box and stays scrolled to its newest message. */
export function Transcript({ chat }: { chat: MatchChat }) {
  const ended = chat.seconds !== null;
  return (
    <div className={`flex overflow-y-auto ${ended ? "max-h-[60svh] flex-col" : "h-full flex-col-reverse"}`}>
      {chat.messages.length === 0 ? (
        <Empty>Nothing written.</Empty>
      ) : (
        <ol className="flex flex-col gap-2 p-4">
          {chat.messages.map((message) => (
            <li key={message.id} dir="auto" className="break-words whitespace-pre-wrap">
              <span className="font-semibold">{message.author_name}</span> {message.body}
            </li>
          ))}
        </ol>
      )}
      {ended && (
        <div className="px-4 pb-4 text-center text-sm text-muted">
          {chat.ending && <p className="break-words">{chat.ending}</p>}
          <p>Conversation ended</p>
        </div>
      )}
    </div>
  );
}
