import { expect, type Page } from "@playwright/test";
import { openRooms, test } from "./people";

// Real calls through LiveKit, with Chrome's beeping fake microphone. Uses a
// little of the free minutes. Runs only when the keys are in .env.local.
test.skip(!process.env.LIVEKIT_URL, "LiveKit is not set up");
test.beforeAll(() => openRooms(["Now Playing", "Big Questions", "Lobby", "Jury"], true));

const voice = (page: Page) => page.getByRole("region", { name: "Voice" });

/** Krisp removes the beeps, as they aren't speech. This lets them through, to test everything else. */
const keepBeeps = (page: Page, more = {}) =>
  page.evaluate((mic) => localStorage.setItem("stroll_mic", JSON.stringify(mic)), { noiseSuppression: false, ...more });

/** The loudest sound arriving from other people over a few seconds. */
const loudness = (page: Page) =>
  page.evaluate(async () => {
    const context = new AudioContext();
    await context.resume();
    const meters = [...document.querySelectorAll("audio")].map((element) => {
      const meter = context.createAnalyser();
      context.createMediaStreamSource(element.srcObject as MediaStream).connect(meter);
      return { meter, element };
    });
    let peak = 0;
    for (let i = 0; i < 60; i++) {
      for (const { meter, element } of meters) {
        const samples = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(samples);
        if (!element.muted && element.volume > 0) peak = Math.max(peak, ...samples.map(Math.abs));
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await context.close();
    return peak;
  });

test("a topic room: in voice at once, then mute, block and leave", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await keepBeeps(page);
  for (const page of [ash, birch]) {
    await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Now Playing/ }).click();
    await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  }
  // A beep isn't speech, so LiveKit doesn't always call it "speaking".
  await expect(voice(ash).getByRole("button", { name: /Birch.*(speaking|mic on)/ })).toBeVisible();
  await expect.poll(() => loudness(ash)).toBeGreaterThan(0.01);

  await ash.getByRole("button", { name: "Mute", exact: true }).click();
  await birch.getByRole("button", { name: "Mute", exact: true }).click();
  await expect(voice(ash).getByRole("button", { name: /Birch.*listening/ })).toBeVisible();
  await birch.getByRole("button", { name: "Turn on mic" }).click();
  await expect(voice(ash).getByRole("button", { name: /Birch.*(speaking|mic on)/ })).toBeVisible();

  await voice(ash).getByRole("button", { name: /Birch/ }).click();
  await ash.getByRole("button", { name: "Block", exact: true }).click();
  await expect(voice(ash).getByRole("button", { name: /Birch.*blocked/ })).toBeVisible();
  expect(await loudness(ash)).toBe(0);
  await ash.getByRole("button", { name: "Turn on mic" }).click();
  await expect(ash.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  // Ash's voice doesn't even arrive, whatever Birch's browser does.
  const arrives = () =>
    birch.evaluate(() => [...document.querySelectorAll("audio")].some(({ srcObject }) => Boolean((srcObject as MediaStream | null)?.getTracks().length)));
  await birch.waitForTimeout(2_000);
  expect(await arrives()).toBe(false);
  await voice(ash).getByRole("button", { name: /Birch/ }).click();
  await ash.getByRole("button", { name: "Unblock", exact: true }).click();
  await expect.poll(arrives).toBe(true);
  await expect.poll(() => loudness(birch)).toBeGreaterThan(0.01);
  await ash.getByRole("button", { name: "Mute", exact: true }).click();

  await birch.getByRole("button", { name: "Hang up" }).click();
  await expect(birch.getByRole("link", { name: "Meet someone by voice" })).toBeVisible();
  await expect(ash.getByText("Just you here")).toBeVisible();
  await expect(voice(ash).getByText("listening", { exact: true })).toHaveCount(1); // Only Ash is left in voice.
});

test("mic settings: a threshold nothing passes, and changes during a call", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  await keepBeeps(birch, { auto: false, threshold: 0 });
  for (const page of [ash, birch]) {
    await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Big Questions/ }).click();
    await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  }
  await expect(voice(ash).getByRole("button", { name: /Birch.*mic on/ })).toBeVisible();
  await ash.waitForTimeout(1500);
  expect(await loudness(ash)).toBeLessThan(0.001);

  await birch.getByRole("button", { name: "Mic settings" }).click();
  await expect(birch.getByLabel("Sensitivity", { exact: true })).toBeVisible();
  await birch.getByLabel("Automatic sensitivity").check();
  await expect(birch.getByLabel("Sensitivity", { exact: true })).toHaveCount(0);
  await expect(birch.getByText("Others would hear this.")).toBeVisible();
  await birch.screenshot({ path: "test-results/mic-settings.png" });
  await expect.poll(() => loudness(ash)).toBeGreaterThan(0.01);

  const beeps = await loudness(ash);

  await birch.getByLabel("Noise suppression").check();
  await expect.poll(() => loudness(ash), { timeout: 25_000 }).toBeLessThan(beeps / 10); // Krisp at work.
  await birch.getByLabel("Noise suppression").uncheck();
  await birch.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => loudness(ash), { timeout: 25_000 }).toBeGreaterThan(beeps / 2);

  await birch.getByRole("button", { name: "Mute", exact: true }).click();
  await birch.getByRole("button", { name: "Mic settings" }).click();
  await birch.getByLabel("Noise suppression").check();
  await birch.getByRole("button", { name: "Done" }).click();
  await ash.waitForTimeout(1500);
  expect(await loudness(ash)).toBeLessThan(0.001);
});

test("a mic test plays your voice back, and nobody in the call hears it", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await keepBeeps(page);
  for (const page of [ash, birch]) {
    await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Now Playing/ }).click();
    await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  }
  await expect.poll(() => loudness(ash)).toBeGreaterThan(0.01);
  await birch.getByRole("button", { name: "Mic settings" }).click();
  await birch.getByRole("button", { name: "Test mic" }).click();
  await expect(birch.getByText("Recording. Say something.")).toBeVisible();
  await expect(birch.getByLabel("Noise suppression")).toBeDisabled();
  await expect(voice(ash).getByRole("button", { name: /Birch.*listening/ })).toBeVisible();
  await expect(birch.getByText("This is how you sound.")).toBeVisible();
  await expect(birch.getByRole("button", { name: "Test mic" })).toBeVisible();
  await expect.poll(() => loudness(ash)).toBeGreaterThan(0.01);
  // Closing halfway turns the mic back on too.
  await birch.getByRole("button", { name: "Test mic" }).click();
  await expect(voice(ash).getByRole("button", { name: /Birch.*listening/ })).toBeVisible();
  await birch.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => loudness(ash)).toBeGreaterThan(0.01);
  // Someone who was muted stays muted.
  await birch.getByRole("button", { name: "Mute", exact: true }).click();
  await birch.getByRole("button", { name: "Mic settings" }).click();
  await birch.getByRole("button", { name: "Test mic" }).click();
  await birch.getByRole("button", { name: "Stop test" }).click();
  await birch.getByRole("button", { name: "Done" }).click();
  await expect(birch.getByRole("button", { name: "Turn on mic" })).toBeVisible();
});

test("the mic can be tested before going in", async ({ page }) => {
  // Listens in on what the page sends to the speakers.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...to: unknown[]) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
      if (to[0] instanceof AudioDestinationNode) {
        const meter = this.context.createAnalyser();
        connect.call(this, meter);
        (window as unknown as { heard: () => number }).heard = () => {
          const samples = new Float32Array(meter.fftSize);
          meter.getFloatTimeDomainData(samples);
          return Math.max(...samples.map(Math.abs));
        };
      }
      return connect.apply(this, to);
    } as typeof AudioNode.prototype.connect;
  });
  const heard = () => page.evaluate(() => (window as unknown as { heard: () => number }).heard());
  await page.goto("/");
  await page.getByRole("button", { name: "Mic settings" }).click();
  await page.getByLabel("Noise suppression").uncheck(); // It would remove the beeps.
  await page.getByRole("button", { name: "Test mic" }).click();
  await expect(page.getByText("Recording. Say something.")).toBeVisible();
  expect(await heard()).toBe(0);
  await page.screenshot({ path: "test-results/mic-test.png" });
  await expect(page.getByText("This is how you sound.")).toBeVisible();
  await expect.poll(heard, { intervals: [50] }).toBeGreaterThan(0.01);
  await expect(page.getByRole("button", { name: "Test mic" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  // What was chosen here is kept for calls.
  await page.getByRole("button", { name: "Mic settings" }).click();
  await expect(page.getByLabel("Noise suppression")).not.toBeChecked();
  await page.setViewportSize({ width: 375, height: 667 });
  await page.screenshot({ path: "test-results/mic-phone.png" });
  await page.getByRole("button", { name: "Done" }).click();
  await page.screenshot({ path: "test-results/mic-front-phone.png", fullPage: true });
});

test("a voice match connects by itself and hangs up on Next", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await keepBeeps(page);
  for (const page of [ash, birch]) await page.getByRole("link", { name: "Meet someone by voice" }).click();
  for (const page of [ash, birch]) {
    await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
    await expect.poll(() => loudness(page)).toBeGreaterThan(0.01);
  }
  await ash.getByRole("button", { name: "Next", exact: true }).click();
  await expect(birch.getByText("This conversation has ended.")).toBeVisible();
  await expect(voice(birch)).toHaveCount(0);
  await expect.poll(() => birch.locator("audio").count()).toBe(0);
});

test("the public voice room is only for talking, and people there can be added", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) {
    await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Public voice/ }).click();
    await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  }
  await expect(ash.getByLabel("Message", { exact: true })).toHaveCount(0);
  await voice(birch).getByRole("button", { name: /Ash/ }).click();
  await birch.getByRole("button", { name: "Add friend" }).click();
  await expect(ash.getByText("Birch wants to be friends")).toBeVisible({ timeout: 20_000 });
  await ash.getByRole("button", { name: "Accept" }).click();
  await expect(ash.getByText("Birch wants to be friends")).toHaveCount(0);
  await ash.screenshot({ path: "test-results/public-voice.png" });
  await ash.setViewportSize({ width: 375, height: 700 });
  await ash.screenshot({ path: "test-results/public-voice-phone.png" });
});

test("nobody gets into a topic room until their microphone works", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  await birch.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Lobby/ }).click();
  await expect(birch.getByText("Just you here")).toBeVisible();
  await ash.evaluate(() => {
    const devices = navigator.mediaDevices as MediaDevices & { real?: MediaDevices["getUserMedia"] };
    devices.real = devices.getUserMedia.bind(devices);
    devices.getUserMedia = () => Promise.reject(new DOMException("No", "NotAllowedError"));
  });
  await ash.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Lobby/ }).click();
  await expect(ash.getByRole("heading", { name: /Turn on your mic to join/ })).toBeVisible();
  await expect(ash.getByText(/Your browser is blocking the microphone/)).toBeVisible();
  await ash.screenshot({ path: "test-results/mic-needed.png" });
  await birch.waitForTimeout(3_000);
  await expect(birch.getByText("Just you here")).toBeVisible(); // Ash isn't in the room.
  await ash.evaluate(() => {
    const devices = navigator.mediaDevices as MediaDevices & { real?: MediaDevices["getUserMedia"] };
    devices.getUserMedia = devices.real!;
  });
  await ash.getByRole("button", { name: "Try again" }).click();
  await expect(ash.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  await expect(birch.getByText("2 here")).toBeVisible();
});

test("without a microphone, voice offers text instead", async ({ guest }) => {
  const ash = await guest("Ash");
  await ash.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("No", "NotAllowedError"));
  });
  await ash.getByRole("link", { name: "Meet someone by voice" }).click();
  await expect(ash.getByText(/Voice needs your microphone/)).toBeVisible();
  await expect(ash.getByRole("link", { name: "Use text instead" })).toHaveAttribute("href", /by=text$/);
  // Coming back asks again.
  await ash.getByRole("link", { name: "Back" }).click();
  await ash.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  });
  await ash.getByRole("link", { name: "Meet someone by voice" }).click();
  await expect(ash.getByRole("heading", { name: "Allow your microphone…" })).toBeVisible();
});

test("someone voted out of the voice room is cut off from the call", async ({ guest }) => {
  const [ash, birch, cedar] = [await guest("Ash"), await guest("Birch"), await guest("Cedar")];
  for (const page of [ash, birch, cedar]) await keepBeeps(page);
  for (const page of [ash, birch, cedar]) {
    await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Jury/ }).click();
    await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
  }
  await voice(ash).getByRole("button", { name: /Cedar/ }).click();
  await ash.getByRole("button", { name: "Vote to kick" }).click();
  await expect(birch.getByText("Kick Cedar?")).toBeVisible();
  await birch.screenshot({ path: "test-results/vote-voice.png" });
  // Even if Cedar's own page wouldn't leave.
  await cedar.route("**/api/call", (route) => route.abort());
  await birch.getByRole("button", { name: "Kick", exact: true }).click();
  await expect(ash.getByText("Cedar was kicked")).toBeVisible();
  await expect(cedar.getByText("Voice disconnected.")).toBeVisible();
  await cedar.unroute("**/api/call");
  await expect(cedar.getByText("You were voted out of this room.")).toBeVisible();
  await expect(voice(ash).getByRole("button", { name: /Cedar/ })).toHaveCount(0);
});
