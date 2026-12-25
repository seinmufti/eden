import type { Participant, Room } from "livekit-client";
import { EVERY, SAMPLES, voiceMeter } from "./voice-meter";

type Meter = { track: MediaStreamTrack; source: MediaStreamAudioSourceNode; analyser: AnalyserNode; hears: ReturnType<typeof voiceMeter> };

const trackOf = (participant: Participant) =>
  participant.isMicrophoneEnabled
    ? [...participant.audioTrackPublications.values()][0]?.audioTrack?.mediaStreamTrack
    : undefined;

/**
 * Tells who is talking right now, from the sound itself. LiveKit's own answer
 * comes from the server, late, and counts any noise.
 */
export function watchTalking(room: Room, onChange: () => void) {
  const context = new AudioContext();
  const samples = new Float32Array(SAMPLES);
  const meters = new Map<string, Meter>();
  let talking = new Set<string>();

  const drop = (id: string) => {
    meters.get(id)?.source.disconnect();
    meters.delete(id);
  };

  function hears(id: string, track: MediaStreamTrack) {
    let meter = meters.get(id);
    if (meter?.track !== track) {
      drop(id);
      const analyser = context.createAnalyser();
      analyser.fftSize = samples.length;
      const source = context.createMediaStreamSource(new MediaStream([track]));
      source.connect(analyser);
      meter = { track, source, analyser, hears: voiceMeter(context.sampleRate) };
      meters.set(id, meter);
    }
    meter.analyser.getFloatTimeDomainData(samples);
    return meter.hears(samples, performance.now());
  }

  const timer = setInterval(() => {
    if (context.state !== "running") return void context.resume().catch(() => {});
    const now = new Set<string>();
    const present = new Set<string>();
    for (const participant of [room.localParticipant, ...room.remoteParticipants.values()]) {
      const track = trackOf(participant);
      if (!track) continue;
      present.add(participant.identity);
      if (hears(participant.identity, track)) now.add(participant.identity);
    }
    for (const id of meters.keys()) if (!present.has(id)) drop(id);
    const changed = now.size !== talking.size || [...now].some((id) => !talking.has(id));
    talking = now;
    if (changed) onChange();
  }, EVERY);

  return {
    has: (id: string) => talking.has(id),
    stop() {
      clearInterval(timer);
      for (const id of [...meters.keys()]) drop(id);
      void context.close();
    },
  };
}
