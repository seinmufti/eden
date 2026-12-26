import type { MatchChat } from "@/lib/types";
import { Empty } from "./Panel";

/** What was written in a 1-on-1 chat. An active one stays scrolled to its newest message. */
export function Transcript({ chat }: { chat: MatchChat }) {
  if (chat.messages.length === 0) return <Empty>Nothing written.</Empty>;
  return (
    <div className={`flex max-h-[60svh] overflow-y-auto p-4 ${chat.seconds === null ? "flex-col-reverse" : "flex-col"}`}>
      <ol className="flex flex-col gap-2">
        {chat.messages.map((message) => (
          <li key={message.id} dir="auto" className="break-words whitespace-pre-wrap">
            <span className="font-semibold">{message.author_name}</span> {message.body}
          </li>
        ))}
      </ol>
    </div>
  );
}
