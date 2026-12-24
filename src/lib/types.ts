export type Person = { id: string; nickname: string };

export type Member = Person & { typing: boolean };

export type Message = {
  id: number;
  user_id: string | null;
  author_name: string;
  body: string;
  created_at: string;
};

export type RoomSummary = { id: string; name: string; people: number; limit: number };

export type MatchMode = "voice" | "text";

export type Status = {
  nickname: string;
  is_admin: boolean;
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
