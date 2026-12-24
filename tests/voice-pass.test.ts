import { createServer, type Server } from "node:http";
import { TokenVerifier } from "livekit-server-sdk";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createVoicePass, removeFromVoice } from "../src/lib/livekit";

vi.mock("server-only", () => ({}));

const SECRET = "test-secret-that-is-long-enough-for-hs256";
let server: Server;
let people: string[] = [];
let removed: unknown[] = [];

beforeAll(async () => {
  // Answers like LiveKit's room service.
  server = createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const method = request.url!.split("/").at(-1);
    if (method === "RemoveParticipant") removed.push(JSON.parse(raw));
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify(
        method === "ListParticipants"
          ? { participants: people.map((identity) => ({ identity })) }
          : method === "ListRooms"
            ? { rooms: [{ name: "r1" }] }
            : {},
      ),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  process.env.LIVEKIT_URL = `ws://127.0.0.1:${port}`;
  process.env.LIVEKIT_API_KEY = "test";
  process.env.LIVEKIT_API_SECRET = SECRET;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

it("gives a pass for one room and the microphone only", async () => {
  people = [];
  const pass = await createVoicePass("r1", { id: "u1", nickname: "Fern" });
  const claims = await new TokenVerifier("test", SECRET).verify(pass!.token);
  expect(claims).toMatchObject({ sub: "u1", name: "Fern" });
  expect(claims.video).toMatchObject({ room: "r1", roomJoin: true, canPublishData: false });
  expect(claims.video!.canPublishSources).toEqual(["microphone"]);
  expect(claims.video!.roomAdmin).toBeUndefined();
  expect(claims.exp! - Date.now() / 1000).toBeLessThanOrEqual(60);
});

it("turns people away at ten, but lets someone inside reconnect", async () => {
  people = Array.from({ length: 10 }, (_, i) => `u${i}`);
  expect(await createVoicePass("r1", { id: "new", nickname: "Late" })).toBeNull();
  expect(await createVoicePass("r1", { id: "u3", nickname: "Back" })).not.toBeNull();
});

it("removes a banned person from voice", async () => {
  people = ["u1", "u2"];
  removed = [];
  await removeFromVoice("u2");
  expect(removed).toEqual([expect.objectContaining({ room: "r1", identity: "u2" })]);
});
