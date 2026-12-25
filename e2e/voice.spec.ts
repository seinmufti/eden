import { expect, type Page } from "@playwright/test";
import { test } from "./people";

// Real calls through LiveKit, with Chrome's beeping fake microphone. Uses a
// little of the free minutes. Runs only when the keys are in .env.local.
test.skip(!process.env.LIVEKIT_URL, "LiveKit is not set up");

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

test("a topic room: listen first, then speak, mute, block and leave", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await keepBeeps(page);
  for (const page of [ash, birch]) {
    await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Now Playing/ }).click();
    await page.getByRole("button", { name: "Join voice" }).click();
    await expect(page.getByRole("button", { name: "Turn on mic" })).toBeVisible();
  }
  await expect(voice(ash).getByRole("button", { name: /Birch.*listening/ })).toBeVisible();
  expect(await loudness(ash)).toBe(0);

  await birch.getByRole("button", { name: "Turn on mic" }).click();
  // A beep isn't speech, so LiveKit doesn't always call it "speaking".
  await expect(voice(ash).getByRole("button", { name: /Birch.*(speaking|mic on)/ })).toBeVisible();
  await expect.poll(() => loudness(ash)).toBeGreaterThan(0.01);

  await birch.getByRole("button", { name: "Mute", exact: true }).click();
  await expect(voice(ash).getByRole("button", { name: /Birch.*listening/ })).toBeVisible();
  await birch.getByRole("button", { name: "Turn on mic" }).click();
  await expect(voice(ash).getByRole("button", { name: /Birch.*(speaking|mic on)/ })).toBeVisible();

  await voice(ash).getByRole("button", { name: /Birch/ }).click();
  await ash.getByRole("button", { name: "Block", exact: true }).click();
  await expect(voice(ash).getByRole("button", { name: /Birch.*blocked/ })).toBeVisible();
  expect(await loudness(ash)).toBe(0);

  await birch.getByRole("button", { name: "Leave voice" }).click();
  await expect(voice(ash).getByText("listening", { exact: true })).toHaveCount(1); // Only Ash is left in voice.
});

test("mic settings: a threshold nothing passes, and changes during a call", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  await keepBeeps(birch, { auto: false, threshold: 0 });
  for (const page of [ash, birch]) {
    await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Big Questions/ }).click();
    await page.getByRole("button", { name: "Join voice" }).click();
    await expect(page.getByRole("button", { name: "Turn on mic" })).toBeVisible();
  }
  await birch.getByRole("button", { name: "Turn on mic" }).click();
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
