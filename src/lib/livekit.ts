import "server-only";
import { AccessToken, RoomConfiguration, RoomServiceClient, TrackSource } from "livekit-server-sdk";

const VOICE_LIMIT = 10;

const settings = () => {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  return url && key && secret ? { url, key, secret } : null;
};

const service = ({ url, key, secret }: NonNullable<ReturnType<typeof settings>>) =>
  new RoomServiceClient(url.replace(/^ws/, "http"), key, secret);

export const voiceIsSetUp = () => settings() !== null;

/** A pass for one room, microphone only. Null when the room's voice is full. */
export async function createVoicePass(room: string, person: { id: string; nickname: string }) {
  const config = settings();
  if (!config) throw new Error("LiveKit is not set up");

  // Fails when nobody has opened the room yet, which means it isn't full.
  const present = await service(config).listParticipants(room).catch(() => []);
  const others = present.filter((participant) => participant.identity !== person.id);
  if (others.length >= VOICE_LIMIT) return null;

  // Short-lived because it is only needed to connect, and a banned person
  // could otherwise use an old one to come back.
  const token = new AccessToken(config.key, config.secret, {
    identity: person.id,
    name: person.nickname,
    ttl: 60,
  });
  token.addGrant({
    room,
    roomJoin: true,
    canSubscribe: true,
    canPublish: true,
    canPublishSources: [TrackSource.MICROPHONE],
    canPublishData: false,
    canUpdateOwnMetadata: false,
  });
  // LiveKit enforces the limit too, for people arriving at the same moment.
  token.roomConfig = new RoomConfiguration({ maxParticipants: VOICE_LIMIT, emptyTimeout: 60 });
  return { url: config.url, token: await token.toJwt() };
}

/** Cuts someone off from one voice room, or from every one they are in. */
export async function removeFromVoice(userId: string, room?: string) {
  const config = settings();
  if (!config) return;
  const client = service(config);
  await Promise.all(
    (await client.listRooms(room ? [room] : undefined)).map(async ({ name }) => {
      const people = await client.listParticipants(name).catch(() => []);
      if (people.some((participant) => participant.identity === userId)) {
        await client.removeParticipant(name, userId);
      }
    }),
  );
}
