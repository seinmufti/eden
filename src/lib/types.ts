/** `nickname` is the name to show: a guest's nickname, or an account's username. */
export type Person = { id: string; nickname: string };

/** `friendship` is null for strangers. "asked" means they asked us. */
export type Member = Person & { typing: boolean; friendship: "sent" | "asked" | "friends" | null };

export type Message = {
  id: number;
  user_id: string | null;
  author_name: string;
  body: string;
  created_at: string;
  /** The people it mentions, with the names they had then. */
  mentions?: Person[];
  /** The message it answers. Null once that one is gone. */
  reply?: Quote | null;
};

/** The beginning of a message, shown with an answer to it. */
export type Quote = Pick<Message, "id" | "user_id" | "author_name" | "body">;

/** One of ours that isn't saved yet, so its id is a made-up one below zero. `problem` is why it failed. */
export type Unsent = Message & { problem: string | null };

/** How many people like a message, and whether we do. */
export type Like = { id: number; count: number; mine: boolean };

/** On kicking someone from a public room. `mine` is null until we vote, and `result` until it's over. */
export type Vote = {
  id: number;
  nickname: string;
  seconds: number;
  yes: number;
  needed: number;
  may_vote: boolean;
  mine: boolean | null;
  result: "kicked" | "stays" | null;
};

/** People talk in a `voice` room and type in the others. */
export type RoomSummary = { id: string; name: string; voice: boolean; people: number; limit: number };

/** `unread` is the newest private message from them we haven't read. */
export type Friend = Person & { guest: boolean; online: boolean; room: { id: string; name: string } | null; unread: number | null };

export type DirectMessage = { id: number; mine: boolean; body: string; created_at: string };

/** `guest` is whether we are one ourselves. */
export type Friends = { guest: boolean; friends: Friend[]; requests: Person[]; sent: string[] };

export type MatchMode = "voice" | "text";

export type MatchCounts = Record<MatchMode, { searching: number; chatting: number }>;

export type LiveNow = {
  rooms: (Omit<RoomSummary, "voice"> & { names: string[] })[];
};

export type Status = {
  nickname: string;
  is_admin: boolean;
  /** Null for guests. */
  email: string | null;
  ban: { reason: string; expires_at: string | null } | null;
};

export type Report = {
  id: number;
  reporter_name: string;
  reported_id: string | null;
  reported_name: string;
  room_label: string;
  reason: string;
  evidence: Message[];
  created_at: string;
  reporters: number;
  past_bans: number;
};

/** The visits that began on one day, and how many of them got each step further. */
export type VisitDay = {
  day: string;
  from_meta: boolean;
  visits: number;
  entered: number;
  joined: number;
  matched: number;
  wrote: number;
};

/** The visits from Facebook and Instagram that began on one day in one country, such as "PH". */
export type CountryDay = Omit<VisitDay, "from_meta"> & { country: string; came_back: number };

/** One 1-on-1 chat, for admins. `seconds` is null while it goes on. */
export type MatchChat = {
  id: string;
  mode: MatchMode;
  began_at: string;
  seconds: number | null;
  /** Such as "Mikki left". Null when it isn't known. */
  ending: string | null;
  people: string[];
  messages: Pick<Message, "id" | "author_name" | "body">[];
};

/** The 1-on-1 chats that began on one day, by voice or by text. */
export type MatchDay = {
  day: string;
  mode: "voice" | "text";
  chats: number;
  typical_seconds: number;
  longest_seconds: number;
  messages: number;
  both_wrote: number;
};

/** The active chats, and which reports are open. `at` is when it was asked for. */
export type AdminNews = { at: number; chats: MatchChat[]; reports: Report["id"][] };
