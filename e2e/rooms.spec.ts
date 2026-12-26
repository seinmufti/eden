import { expect, type Page } from "@playwright/test";
import { say, sql, test } from "./people";

// Each test uses its own room, because these run alongside the matching tests.
test.beforeEach(() =>
  sql("delete from messages m using rooms r where r.id = m.room_id and r.name in ('The Porch', 'Night Owls')"),
);

test("two people talk in a room and see each other come and go", async ({ guest, browser }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];

  const outside = await (await browser.newContext()).newPage();
  await outside.goto("/");
  await expect(outside.getByText("Bump into someone new.")).toBeVisible();
  await expect(outside.getByText(/online/)).toHaveCount(0);
  await outside.screenshot({ path: "test-results/front.png" });
  await expect(outside.getByText("You can add friends as a guest.")).toBeVisible();
  await outside.getByRole("button", { name: "create an account" }).click();
  await expect(outside.getByRole("heading", { name: "Create a new account" })).toBeVisible();
  await outside.getByRole("button", { name: "Guest", exact: true }).click();
  await outside.setViewportSize({ width: 375, height: 667 });
  await outside.screenshot({ path: "test-results/front-phone.png" });
  await outside.context().close();

  await ash.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /The Porch/ }).click();
  await expect(ash.getByText("Just you here")).toBeVisible();
  await birch.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /The Porch/ }).click();
  await expect(ash.getByText("2 here")).toBeVisible();

  await ash.getByLabel("Message", { exact: true }).fill("hel");
  await expect(birch.getByText("Ash is typing…")).toBeVisible();
  await expect(ash.getByText("is typing…")).toHaveCount(0);
  await say(ash, "hello <b>there</b>");
  await expect(birch.getByText("hello <b>there</b>")).toBeVisible();
  await expect(birch.getByText("is typing…")).toHaveCount(0);
  await say(birch, "مرحبا 👋");
  await expect(ash.getByText("مرحبا 👋")).toBeVisible();
  await expect(ash.getByText("hello <b>there</b>")).toHaveCount(1);

  await birch.reload();
  await expect(birch.getByText("hello <b>there</b>")).toBeVisible();
  await expect(birch.getByText("2 here")).toBeVisible();
  await say(birch, "back again");
  await expect(ash.getByText("back again")).toBeVisible();

  await birch.close();
  await expect(ash.getByText("Just you here")).toBeVisible();
});

test("the list shows names and places taken, and a full room says so", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  const room = ash.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Language Swap/ });
  await expect(room).toHaveText("Language Swap0/10 people");
  await sql(`with people as (
      insert into profiles (id, nickname, age_confirmed_at, created_at)
      select gen_random_uuid(), 'Filler', now(), now() - interval '1 hour' from generate_series(1, 9) returning id)
    insert into room_members (room_id, user_id) select r.id, p.id from rooms r, people p where r.name = 'Language Swap'`);
  try {
    await birch.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Language Swap/ }).click();
    await expect(birch.getByText("10 here")).toBeVisible();
    await ash.reload();
    await expect(room).toHaveText("Language Swap10/10 people");
    await ash.screenshot({ path: "test-results/home.png" });
    await room.click();
    await expect(ash.getByText("This room is full.")).toBeVisible();
    await expect(ash.getByRole("link", { name: "All rooms" })).toBeVisible();
  } finally {
    await sql("delete from profiles where nickname = 'Filler'");
  }
});

test("the login form works with only the keyboard", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/");
  const nickname = page.getByLabel("Nickname");
  const age = page.getByLabel("I'm 18 or older");
  await nickname.click();
  await page.keyboard.type("Keys");
  await page.keyboard.press("Enter"); // The browser points at what's missing.
  await expect(age).toBeFocused();
  await nickname.focus();
  await page.keyboard.press("Tab");
  await expect(age).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Start strolling" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(age).toBeChecked();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Hi, Keys.")).toBeVisible();
  await context.close();
});

test("the dictionary scrap says the word", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start strolling" })).toBeVisible();
  await page.getByRole("button", { name: "Hear how to say stroll" }).click();
  await expect.poll(() => page.locator("audio").evaluate((audio: HTMLAudioElement) => audio.ended && audio.duration > 0.2)).toBe(true);
});

test("feedback is kept for the admin page", async ({ guest }) => {
  const ash = await guest("Ash");
  const text = `More rooms please ${Date.now()}`;
  await ash.getByRole("button", { name: "Feedback" }).click();
  await ash.getByRole("textbox", { name: "What would make Stroll better?" }).fill(text);
  await ash.getByRole("button", { name: "Send", exact: true }).click();
  await expect(ash.getByText("Your feedback was sent.")).toBeVisible();
  await ash.getByRole("button", { name: "Done" }).click();

  const warden = await guest("Feedback Warden");
  await sql("update profiles set is_admin = true where nickname = 'Feedback Warden'");
  await warden.goto("/admin/feedback");
  await expect(warden.getByText(text)).toBeVisible();
});

test("a guest is asked before leaving, then starts over", async ({ guest }) => {
  const ash = await guest("Ash");
  await ash.getByRole("button", { name: "Log out" }).click();
  await ash.getByRole("button", { name: "Stay" }).click();
  await expect(ash.getByText("Hi, Ash.")).toBeVisible();
  await ash.getByRole("button", { name: "Log out" }).click();
  await ash.getByRole("button", { name: "Leave" }).click();
  await expect(ash.getByLabel("Nickname")).toBeVisible();
});

test("blocking hides someone in a room and can be undone", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Night Owls/ }).click();
  await say(birch, "annoying message");
  await expect(ash.getByText("annoying message")).toBeVisible();
  await ash.getByRole("log").getByRole("button", { name: "Birch" }).click();
  await ash.getByRole("button", { name: "Block", exact: true }).click();
  await expect(ash.getByText("annoying message")).toHaveCount(0);
  await say(birch, "still here");
  const elsewhere = await guest("Cedar");
  const live = elsewhere.getByRole("complementary", { name: "Live now" });
  await expect(live.getByRole("link", { name: /Night Owls/ })).toContainText(/Ash, Birch|Birch, Ash/);
  await elsewhere.screenshot({ path: "test-results/live.png" });
  await elsewhere.setViewportSize({ width: 375, height: 740 });
  await live.scrollIntoViewIfNeeded();
  await elsewhere.screenshot({ path: "test-results/live-phone.png", fullPage: true });
  await say(ash, "peace");
  await expect(ash.getByText("peace")).toBeVisible();
  await expect(ash.getByText("still here")).toHaveCount(0);
  await say(birch, "one more"); // By the time it shows, "peace" would have too.
  await expect(birch.getByText("one more")).toBeVisible();
  await birch.waitForTimeout(3_000);
  await expect(birch.getByText("peace")).toHaveCount(0);

  await ash.getByRole("link", { name: "All rooms" }).click();
  await ash.getByText("Blocked people (1)").click();
  await ash.getByRole("button", { name: "Unblock" }).click();
  await expect(ash.getByText("Blocked people")).toHaveCount(0);
});

test("voice stays out of sight until it is set up", async ({ guest }) => {
  test.skip(Boolean(process.env.LIVEKIT_URL), "LiveKit is set up");
  const ash = await guest("Ash");
  await ash.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Big Questions/ }).click();
  await expect(ash.getByText("Just you here")).toBeVisible();
  await expect(ash.getByRole("button", { name: "Join voice" })).toHaveCount(0);
  await ash.goto("/");
  await expect(ash.getByRole("link", { name: "Meet someone by voice" })).toHaveCount(0);
});

test("messages can be liked with the heart or a double click", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Night Owls|Gaming/ }).first().click();
  const text = `Like me ${Date.now()}`;
  await say(ash, text);
  const row = (page: Page) => page.getByText(text, { exact: true }).locator("..");
  await expect(row(ash)).toBeVisible();
  await expect(row(ash).getByRole("button")).toHaveCount(0); // Not your own.
  const heart = row(birch).getByRole("button", { name: /^Like/ });
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(row(ash).getByRole("img", { name: "1 like" })).toBeVisible();
  await birch.screenshot({ path: "test-results/likes-birch.png" });
  await ash.setViewportSize({ width: 360, height: 640 });
  await ash.screenshot({ path: "test-results/likes-ash-phone.png" });
  await birch.waitForTimeout(2_500); // Still there after the next sync.
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await heart.click();
  await expect(row(ash).getByRole("img")).toHaveCount(0);
  await birch.getByText(text, { exact: true }).dblclick();
  await expect(row(ash).getByRole("img", { name: "1 like" })).toBeVisible();
});

test("a background tab says how many messages came in", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Night Owls/ }).click();
  await say(ash, "before");
  await expect(birch.getByText("before", { exact: true })).toBeVisible();
  const hide = (hidden: boolean) =>
    birch.evaluate((value) => {
      Object.defineProperty(document, "hidden", { value, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  const icon = () => birch.evaluate(() => document.querySelector<HTMLLinkElement>('link[rel="icon"]')!.href);
  const plain = await icon();
  await hide(true);
  await expect(birch).toHaveTitle("Stroll");
  await say(ash, "one");
  await expect(birch).toHaveTitle("(1) New message · Stroll");
  await expect(ash.getByLabel("Message", { exact: true })).toHaveValue("");
  await say(ash, "two");
  await expect(birch).toHaveTitle("(2) New messages · Stroll");
  await expect.poll(icon).toMatch(/^data:image\/svg/);
  await hide(false);
  await expect(birch).toHaveTitle("Stroll");
  expect(await icon()).toBe(plain);
  await expect(ash).toHaveTitle("Stroll");
});

test("a message shows at once, in order, and can be sent again if it fails", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Night Owls/ }).click();
  await expect(birch.getByText("2 here")).toBeVisible();
  const mine = (text: string) => ash.getByRole("log").getByText(text, { exact: true });

  // The answers are slow, but the messages do get there.
  await ash.route("**/api/call", async (route) => {
    if (route.request().postDataJSON().fn !== "send_message") return route.continue();
    const response = await route.fetch();
    await new Promise((done) => setTimeout(done, 3_000));
    await route.fulfill({ response });
  });
  for (const text of ["same", "same", "last"]) await say(ash, text);
  await expect(mine("last")).toBeVisible({ timeout: 1_000 });
  await expect(ash.getByLabel("Message", { exact: true })).toHaveValue("");
  await expect(birch.getByText("last", { exact: true })).toBeVisible();
  await ash.waitForTimeout(3_500);
  for (const page of [ash, birch]) await expect(page.getByRole("log").locator("p[dir]")).toHaveText(["same", "same", "last"]);
  await ash.unroute("**/api/call");

  await ash.route("**/api/call", (route) =>
    route.request().postDataJSON().fn === "send_message" ? route.abort() : route.continue(),
  );
  await say(ash, "lost");
  await expect(ash.getByText("Not sent.")).toBeVisible();
  await ash.screenshot({ path: "test-results/not-sent.png" });
  await ash.unroute("**/api/call");
  await ash.getByRole("button", { name: "Try again" }).click();
  await expect(birch.getByText("lost", { exact: true })).toBeVisible();
  await expect(ash.getByText("Not sent.")).toHaveCount(0);
  await expect(mine("lost")).toHaveCount(1);
});

test("one check that gets stuck does not freeze the chat", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /The Porch/ }).click();
  await expect(birch.getByText("2 here")).toBeVisible();
  let stuck = false;
  await birch.route("**/api/call", (route) => {
    if (stuck || route.request().postDataJSON().fn !== "room_sync") return route.continue();
    stuck = true; // Never answered.
  });
  await expect.poll(() => stuck).toBe(true);
  await say(ash, "still there?");
  await expect(birch.getByText("still there?", { exact: true })).toBeVisible();
});

test("messages between people who are chatting arrive quickly", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /The Porch/ }).click();
  await expect(birch.getByText("2 here")).toBeVisible();
  await say(ash, "warm up");
  await expect(birch.getByText("warm up", { exact: true })).toBeVisible();
  const took: number[] = [];
  for (let i = 0; i < 5; i++) {
    const began = Date.now();
    await say(ash, `quick ${i}`);
    await birch.getByText(`quick ${i}`, { exact: true }).waitFor();
    took.push(Date.now() - began);
  }
  console.log("Arrived after (ms):", took.join(", "));
  expect(took.sort((a, b) => a - b)[2]).toBeLessThan(1_500);
});

test("guests are told now and then that an account keeps their friends", async ({ guest }) => {
  const ash = await guest("Ash");
  await ash.clock.install();
  await ash.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Night Owls/ }).click();
  const chat = ash.getByRole("log");
  const tip = chat.getByText("You can add friends as a guest.");
  await expect(tip).toBeVisible();
  await expect(tip.getByRole("link", { name: "create an account" })).toHaveAttribute("href", "/register");
  await say(ash, "Anyone here?");
  await expect(chat.getByText("Anyone here?")).toBeVisible();
  const tipIsLast = async () => (await tip.boundingBox())!.y > (await chat.getByText("Anyone here?").boundingBox())!.y;
  expect(await tipIsLast()).toBe(false);
  await ash.waitForTimeout(3_000); // Until the message is saved.
  await ash.clock.fastForward("10:00");
  await expect.poll(tipIsLast).toBe(true);
  await expect(tip).toHaveCount(1);
  await ash.setViewportSize({ width: 375, height: 700 });
  await ash.screenshot({ path: "test-results/guest-tip.png" });
});
