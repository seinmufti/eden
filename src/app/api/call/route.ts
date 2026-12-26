import { callAs, raisedCode, wasBadInput } from "@/lib/db";
import { missingEnv } from "@/lib/env";
import { readSession } from "@/lib/session";

/** Everything a browser may do, with each action's arguments in order. */
const ACTIONS = new Map([
  ["join_room", ["room"]],
  ["room_sync", ["room", "after"]],
  ["leave_room", ["room"]],
  ["close_room", ["room"]],
  ["send_message", ["room", "body"]],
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
  ["report_person", ["user", "room", "reason"]],
]);

const fail = (error: string, status: number) => Response.json({ data: null, error }, { status });

export async function POST(request: Request) {
  if (missingEnv().length) return fail("not_set_up", 503);
  const body = await request.json().catch(() => null);
  const params = ACTIONS.get(body?.fn);
  if (!params) return fail("unknown", 404);
  const id = await readSession();
  if (!id) return fail("not_active", 401);

  try {
    const data = await callAs(id, body.fn, ...params.map((name) => body.args?.[name] ?? null));
    return Response.json({ data, error: null });
  } catch (error) {
    const code = raisedCode(error);
    if (code) return fail(code, 400);
    if (wasBadInput(error)) return fail("bad_request", 400);
    console.error(`${body.fn} failed:`, error);
    return fail("server", 500);
  }
}
