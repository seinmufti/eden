"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  captureOptions, changeMic, DEFAULT_MIC, echoLater, LOUDEST, micSettings, onMicChange, openGate, QUIETEST, type MicLevel,
} from "@/lib/mic";

const SWITCHES = [
  ["noiseSuppression", "Noise suppression"],
  ["echoCancellation", "Echo cancellation"],
  ["autoGainControl", "Automatic volume"],
] as const;

const TEST_SECONDS = 5;

const percent = (decibels: number) =>
  Math.min(100, Math.max(0, ((decibels - QUIETEST) / (LOUDEST - QUIETEST)) * 100));

function Switch({ label, on, disabled, onChange }: { label: string; on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 has-disabled:cursor-default has-disabled:opacity-60">
      <span className="font-medium">{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="relative h-6 w-10 shrink-0 cursor-[inherit] appearance-none rounded-full bg-line transition-colors before:absolute before:top-1 before:left-1 before:size-4 before:rounded-full before:bg-white before:transition-transform checked:bg-night checked:before:translate-x-4 checked:before:bg-white"
      />
    </label>
  );
}

/**
 * Changes apply at once, also in the middle of a call. Mount it to open it.
 * `onTest` hears when a test starts and ends, so a call can go quiet meanwhile.
 */
export function MicSettings({ onClose, onTest }: { onClose: () => void; onTest?: (testing: boolean) => void }) {
  const settings = useSyncExternalStore(onMicChange, micSettings, () => DEFAULT_MIC);
  const dialog = useRef<HTMLDialogElement>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [meter, setMeter] = useState<MicLevel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<"off" | "recording" | "playing">("off");
  const testing = test !== "off";
  const mic = useRef<{ context: AudioContext; raw: MediaStreamTrack; gated: MediaStreamTrack } | null>(null);
  const endTest = useRef<(() => void) | null>(null);
  const { deviceId, noiseSuppression, echoCancellation, autoGainControl } = settings;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  // Listens to the microphone for the level bar. Nothing here is sent anywhere.
  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let gate: Awaited<ReturnType<typeof openGate>> | undefined;
    const context = new AudioContext();
    void (async () => {
      try {
        const audio = captureOptions({ ...micSettings(), deviceId, noiseSuppression, echoCancellation, autoGainControl });
        stream = await navigator.mediaDevices.getUserMedia({ audio });
        if (stopped) return;
        setDevices((await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "audioinput"));
        await context.resume();
        gate = await openGate(context, stream.getAudioTracks()[0], (level) => !stopped && setMeter(level));
        if (stopped) gate.close();
        else {
          mic.current = { context, raw: stream.getAudioTracks()[0], gated: gate.track };
          setError(null);
        }
      } catch {
        if (!stopped) setError("We couldn't use your microphone. Allow it in the address bar and check it's plugged in.");
      } finally {
        if (stopped) stream?.getTracks().forEach((track) => track.stop());
      }
    })();
    return () => {
      stopped = true;
      endTest.current?.();
      mic.current = null;
      setMeter(null); // No testing until the next one listens.
      gate?.close();
      stream?.getTracks().forEach((track) => track.stop());
      void context.close();
    };
  }, [deviceId, noiseSuppression, echoCancellation, autoGainControl]);

  /** Records a few seconds, then plays them. */
  function startTest() {
    if (!mic.current || endTest.current) return;
    const { context, raw, gated } = mic.current;
    // In a call, automatic sensitivity sends everything.
    const silence = echoLater(context, settings.auto ? raw : gated, TEST_SECONDS);
    const timers = [
      setTimeout(() => setTest("playing"), TEST_SECONDS * 1000),
      setTimeout(() => endTest.current?.(), TEST_SECONDS * 2000 + 200),
    ];
    endTest.current = () => {
      endTest.current = null;
      timers.forEach(clearTimeout);
      silence();
      setTest("off");
      onTest?.(false);
    };
    setTest("recording");
    onTest?.(true);
  }

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === dialog.current && onClose()}
      aria-labelledby="mic-title"
      className="m-auto max-h-[calc(100svh-2rem)] w-[min(26rem,calc(100svw-2rem))] rounded-xl bg-paper text-ink backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-4 p-5">
        <h2 id="mic-title" className="text-xl font-bold">
          Mic settings
        </h2>
        {error && (
          <p role="alert" className="text-alert">
            {error}
          </p>
        )}
        <label className="flex flex-col gap-2">
          <span className="font-medium">Microphone</span>
          <select
            value={devices.some((device) => device.deviceId === deviceId) ? deviceId : ""}
            disabled={testing}
            onChange={(event) => changeMic({ deviceId: event.target.value })}
            className="disabled:opacity-60 h-11 w-full rounded-lg border border-line bg-pavement px-4"
          >
            <option value="">Browser default</option>
            {devices
              .filter((device) => device.deviceId && device.deviceId !== "default")
              .map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || "Microphone"}
                </option>
              ))}
          </select>
        </label>

        <div className="flex flex-col gap-4">
          <Switch
            label="Automatic sensitivity"
            on={settings.auto}
            disabled={testing}
            onChange={(auto) => changeMic({ auto })}
          />
          <div className="flex flex-col gap-2">
            <div className="relative h-3 overflow-hidden rounded-full bg-pavement" aria-hidden="true">
              <div
                className={`h-full rounded-full ${meter?.open ? "bg-go" : "bg-line"}`}
                style={{ width: `${percent(meter?.level ?? QUIETEST)}%` }}
              />
              {!settings.auto && (
                <div className="absolute inset-y-0 w-1 bg-ink" style={{ left: `calc(${percent(settings.threshold)}% - 2px)` }} />
              )}
            </div>
            {!settings.auto && (
              <input
                type="range"
                aria-label="Sensitivity"
                aria-valuetext={`${settings.threshold} decibels`}
                min={QUIETEST}
                max={LOUDEST}
                value={settings.threshold}
                onChange={(event) => changeMic({ threshold: event.target.valueAsNumber })}
                className="h-8 w-full accent-night"
              />
            )}
            <p role="status" className="text-sm text-muted">
              {test === "recording"
                ? "Recording. Say something."
                : test === "playing"
                  ? "This is how you sound."
                  : meter?.open
                    ? "Others would hear this."
                    : settings.auto
                      ? "Say something."
                      : "Say something. Sound past the line gets sent."}
            </p>
            <button
              onClick={() => (testing ? endTest.current?.() : startTest())}
              disabled={Boolean(error) || !meter}
              className="h-11 rounded-lg border border-line px-5 font-semibold hover:bg-curb disabled:opacity-60"
            >
              {testing ? "Stop test" : "Test mic"}
            </button>
          </div>
        </div>

        {SWITCHES.map(([name, label]) => (
          <Switch key={name} label={label} on={settings[name]} disabled={testing} onChange={(on) => changeMic({ [name]: on })} />
        ))}
        <button onClick={onClose} className="h-11 rounded-lg bg-night px-5 font-bold text-white hover:bg-night-soft">
          Done
        </button>
      </div>
    </dialog>
  );
}
