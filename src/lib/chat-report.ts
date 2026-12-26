import type { MatchChat } from "./types";

export const length = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`);

export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Baghdad" });

export const chatTitle = ({ people, messages }: MatchChat) =>
  (people.length ? people : [...new Set(messages.map((message) => message.author_name))]).join(" and ") || "Nobody left";

export const chatDetails = ({ mode, began_at, seconds }: MatchChat) =>
  [mode === "voice" ? "Voice" : "Text", when(began_at), seconds === null ? "still going" : length(seconds)].join(", ");

/** The daily email. Chats where nothing was written are only counted, as calls aren't recorded. */
export function chatReport(chats: MatchChat[]) {
  const written = chats.filter(({ messages }) => messages.length > 0);
  const count = chats.length === 1 ? "1 chat" : `${chats.length} chats`;
  return {
    subject: `Stroll: ${count}, ${written.length} with messages`,
    text: [
      `${count} since the last report, ${written.length} with messages.`,
      ...written.map((chat) =>
        [chatTitle(chat), chatDetails(chat), "", ...chat.messages.map(({ author_name, body }) => `${author_name}: ${body}`), "", ...(chat.ending ? [chat.ending] : []), "Conversation ended"].join("\n"),
      ),
    ].join("\n\n----------\n\n"),
  };
}
