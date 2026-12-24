"use client";

import type { Room } from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import type { Person } from "@/lib/types";

type Speaker = Person & { muted: boolean; speaking: boolean };
type State = "off" | "connecting" | "on" | "reconnecting";

const micProblem = (error: unknown) =>
  error instanceof DOMException && error.name === "NotAllowedError"
    ? "Your browser is blocking the microphone. Allow it in the address bar, then try again."
    : "We couldn't use your microphone. Check that it's plugged in and not in use.";

/**
 * Voice for one room. Topic rooms start as listen-only; a match (`direct`)
 * connects by itself with the microphone on.
 */
export function VoicePanel({
  roomId,
  me,
  direct,
  ready,
  hidden,
  onPerson,
}: {
  roomId: string;
  me: string;
  direct: boolean;
  /** False until Eden has let us into the room, which voice depends on. */
  ready: boolean;
  hidden: ReadonlySet<string>;
  onPerson: (person: Person) => void;
}) {
  const [state, setState] = useState<State>("off");
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [micOn, setMicOn] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const room = useRef<Room | null>(null);
  const attempt = useRef(0);
  const audio = useRef<HTMLDivElement>(null);
  const hiddenNow = useRef(hidden);

  const applyHidden = useCallback(() => {
    for (const participant of room.current?.remoteParticipants.values() ?? []) {
      participant.setVolume(hiddenNow.current.has(participant.identity) ? 0 : 1);
    }
  }, []);

  useEffect(() => {
    hiddenNow.current = hidden;
    applyHidden();
  }, [hidden, applyHidden]);

  const leave = useCallback(() => {
    attempt.current++;
    void room.current?.disconnect();
    room.current = null;
    audio.current?.replaceChildren();
    setState("off");
    setSpeakers([]);
    setMicOn(false);
    setNeedsTap(false);
  }, []);

  const setMic = useCallback(async (on: boolean) => {
    setError(null);
    try {
      await room.current?.localParticipant.setMicrophoneEnabled(on);
    } catch (cause) {
      setError(micProblem(cause));
    }
  }, []);

  const join = useCallback(
    async (withMic: boolean) => {
      const mine = ++attempt.current;
      const stale = () => attempt.current !== mine;
      setError(null);
      setState("connecting");
      let next: Room | null = null;
      try {
        const [{ Room, RoomEvent, Track, setLogLevel }, response] = await Promise.all([
          import("livekit-client"),
          fetch(`${BASE_PATH}/api/voice-token`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ room: roomId }),
          }),
        ]);
        if (stale()) return;
        const pass = await response.json();
        if (stale()) return;
        if (!response.ok) {
          setState("off");
          setError(pass.error);
          return;
        }

        setLogLevel("warn");
        const live = new Room({
          audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        next = live;
        const refresh = () => {
          if (stale()) return;
          applyHidden();
          setMicOn(live.localParticipant.isMicrophoneEnabled);
          setNeedsTap(!live.canPlaybackAudio);
          setSpeakers(
            [live.localParticipant, ...live.remoteParticipants.values()].map((participant) => ({
              id: participant.identity,
              nickname: participant.name || "Someone",
              muted: !participant.isMicrophoneEnabled,
              speaking: participant.isSpeaking,
            })),
          );
        };
        live
          .on(RoomEvent.TrackSubscribed, (track) => {
            if (!stale() && track.kind === Track.Kind.Audio) audio.current?.append(track.attach());
            refresh();
          })
          .on(RoomEvent.TrackUnsubscribed, (track) => {
            for (const element of track.detach()) element.remove();
            refresh();
          })
          .on(RoomEvent.ParticipantConnected, refresh)
          .on(RoomEvent.ParticipantDisconnected, refresh)
          .on(RoomEvent.TrackMuted, refresh)
          .on(RoomEvent.TrackUnmuted, refresh)
          .on(RoomEvent.LocalTrackPublished, refresh)
          .on(RoomEvent.LocalTrackUnpublished, refresh)
          .on(RoomEvent.ActiveSpeakersChanged, refresh)
          .on(RoomEvent.AudioPlaybackStatusChanged, refresh)
          .on(RoomEvent.Reconnecting, () => !stale() && setState("reconnecting"))
          .on(RoomEvent.Reconnected, () => !stale() && setState("on"))
          .on(RoomEvent.Disconnected, () => {
            if (stale()) return; // We left on purpose.
            leave();
            setError("Voice disconnected.");
          });

        await live.connect(pass.url, pass.token);
        if (stale()) return void live.disconnect();
        room.current = live;
        setState("on");
        refresh();
        if (withMic) await setMic(true);
      } catch (cause) {
        console.error("Voice failed:", cause);
        void next?.disconnect();
        if (stale()) return;
        leave();
        setError("Voice didn't connect. Try again in a moment.");
      }
    },
    [roomId, applyHidden, leave, setMic],
  );

  useEffect(() => {
    // Deferred so a mount that is undone straight away never connects.
    const timer = direct ? setTimeout(() => void join(true)) : undefined;
    return () => {
      clearTimeout(timer);
      leave();
    };
  }, [direct, join, leave]);

  const button = "h-11 rounded-lg px-4 font-semibold";
  const strong = `${button} bg-bloom text-soil hover:bg-bloom-bright`;
  const quiet = `${button} border border-edge hover:bg-edge`;

  return (
    <section aria-label="Voice" className="flex flex-col gap-3">
      <div ref={audio} hidden />
      <div className="flex flex-wrap items-center gap-2">
        {state === "off" && (
          <button className={`${strong} disabled:opacity-60`} disabled={!ready} onClick={() => join(direct)}>
            {direct ? "Reconnect voice" : "Join voice"}
          </button>
        )}
        {state === "connecting" && <p role="status">Connecting voice…</p>}
        {state === "reconnecting" && <p role="status">Reconnecting voice…</p>}
        {state === "on" && (
          <button className={micOn ? quiet : strong} onClick={() => setMic(!micOn)}>
            {micOn ? "Mute" : "Turn on mic"}
          </button>
        )}
        {state !== "off" && !direct && (
          <button className={quiet} onClick={leave}>
            Leave voice
          </button>
        )}
        {needsTap && (
          <button className={strong} onClick={() => room.current?.startAudio()}>
            Turn on sound
          </button>
        )}
      </div>
      {state === "off" && !direct && !error && (
        <p className="text-sm text-mist">You join listening. Nobody hears you until you turn on your mic.</p>
      )}
      {error && (
        <p role="alert" className="text-bloom">
          {error}
        </p>
      )}
      {speakers.length > 0 && (
        <ul className="flex flex-wrap gap-2 lg:flex-col">
          {speakers.map((speaker) => (
            <li key={speaker.id}>
              <button
                disabled={speaker.id === me}
                onClick={() => onPerson(speaker)}
                className={`flex max-w-full items-center gap-2 rounded-lg px-3 py-2 text-left ring-2 enabled:hover:bg-edge ${
                  speaker.speaking && !hidden.has(speaker.id) ? "ring-bloom" : "ring-transparent"
                }`}
              >
                <span className="truncate font-medium">{speaker.id === me ? "You" : speaker.nickname}</span>
                <span className="shrink-0 text-sm text-mist">
                  {hidden.has(speaker.id) ? "blocked" : speaker.muted ? "listening" : speaker.speaking ? "speaking" : "mic on"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
