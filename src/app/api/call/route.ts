import { after } from "next/server";
import { callAs, raisedCode, wasBadInput } from "@/lib/db";
import { missingEnv } from "@/lib/env";
import { removeFromVoice } from "@/lib/livekit";
import { readSession } from "@/lib/session";
import { UPDATE_HEADER } from "@/lib/updating";

/** Everything a browser may do, with each action's arguments in order. */
const ACTIONS = new Map([
  ["join_room", ["room"]],
  ["room_sync", ["room", "after"]],
  ["leave_room", ["room"]],
  ["close_room", ["room"]],
  ["send_message", ["room", "body", "mentions", "reply"]],
  ["like_message", ["room", "message", "liked"]],
  ["set_typing", ["room", "typing"]],
  ["find_match", ["mode"]],
  ["live_now", []],
  ["stop_matching", []],
  ["block_person", ["user"]],
  ["unblock_person", ["user"]],
  ["my_blocks", []],
  ["my_friends", []],
  ["add_friend", ["user", "room"]],
  ["accept_friend", ["user"]],
  ["remove_friend", ["user"]],
  ["send_direct", ["user", "body"]],
  ["direct_sync", ["user", "after"]],
  ["start_kick", ["room", "user"]],
  ["vote_kick", ["room", "vote", "kick"]],
  ["report_person", ["user", "room", "reason"]],
]);

const UPDATE_CHECK_MS = 3_000;
let checked = 0;
let ends = 0;

/** Asked now and then rather than for every action. It must never get in the way of one. */
async function updateHeaders(): Promise<HeadersInit> {
  if (Date.now() - checked > UPDATE_CHECK_MS) {
    checked = Date.now();
    const left = await callAs<number | null>(null, "update_left").catch(() => null);
    ends = left ? Date.now() + left * 1000 : 0;
  }
  const left = Math.ceil((ends - Date.now()) / 1000);
  return left > 0 ? { [UPDATE_HEADER]: String(left) } : {};
}

const fail = (error: string, status: number) => Response.json({ data: null, error }, { status });

export async function POST(request: Request) {
  if (missingEnv().length) return fail("not_set_up", 503);
  const body = await request.json().catch(() => null);
  const params = ACTIONS.get(body?.fn);
  if (!params) return fail("unknown", 404);
  const id = await readSession();
  if (!id) return fail("not_active", 401);

  try {
    const [data, headers] = await Promise.all([
      callAs<unknown>(id, body.fn, ...params.map((name) => body.args?.[name] ?? null)),
      updateHeaders(),
    ]);
    // Their own page leaves the call too, but that can't be relied on.
    if (body.fn === "vote_kick" && typeof data === "string") {
      after(() => removeFromVoice(data, body.args.room).catch((cause) => console.error("Kicked, but still in voice:", cause)));
    }
    return Response.json({ data, error: null }, { headers });
  } catch (error) {
    const code = raisedCode(error);
    if (code) return fail(code, 400);
    if (wasBadInput(error)) return fail("bad_request", 400);
    console.error(`${body.fn} failed:`, error);
    return fail("server", 500);
  }
}
