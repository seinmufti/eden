import { expect, type Page } from "@playwright/test";
import { openRooms, say, sql, test } from "./people";

// Each test uses its own room, because these run alongside the matching tests.
test.beforeAll(() => openRooms(["The Porch", "Night Owls", "Language Swap", "Courtroom"]));
test.beforeEach(() =>
  sql("delete from messages m using rooms r where r.id = m.room_id and r.name in ('The Porch', 'Night Owls')"),
);

test("two people talk in a room and see each other come and go", async ({ guest, browser }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];

  const outside = await (await browser.newContext()).newPage();
  await outside.goto("/");
  await expect(outside.getByText("Bump into someone new.")).toBeVisible();
  await expect(outside.getByText(/online/)).toHaveCount(0);
  await expect(outside.getByRole("link", { name: "Follow us @stroll.chat" })).toHaveAttribute("href", "https://www.instagram.com/stroll.chat/");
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

test("the public chat is only for typing, and people there can be added", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  await ash.screenshot({ path: "test-results/two-rooms.png" });
  for (const page of [ash, birch]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Public chat/ }).click();
  await expect(ash.getByText("2 here")).toBeVisible();
  await expect(ash.getByRole("region", { name: "Voice" })).toHaveCount(0);
  await say(ash, "typing only");
  await expect(birch.getByText("typing only")).toBeVisible();
  await birch.getByRole("region", { name: "People here" }).getByRole("button", { name: "Ash" }).click();
  await birch.getByRole("button", { name: "Add friend" }).click();
  await expect(ash.getByText("Birch wants to be friends")).toBeVisible({ timeout: 20_000 });
  await ash.screenshot({ path: "test-results/public-chat.png" });
  await ash.setViewportSize({ width: 375, height: 700 });
  await ash.screenshot({ path: "test-results/public-chat-phone.png" });
});

test("friends write each other in small chats at the bottom", async ({ guest }) => {
  test.setTimeout(100_000);
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  const names = [`Rowan${Date.now() % 1e6}`, `Linden${Date.now() % 1e6}`];
  await sql("update profiles set nickname = $1 where id = (select id from profiles where nickname = 'Ash' order by created_at desc limit 1)", [names[0]]);
  await sql("update profiles set nickname = $1 where id = (select id from profiles where nickname = 'Birch' order by created_at desc limit 1)", [names[1]]);
  await sql("insert into friendships (requester_id, addressee_id, status) select a.id, b.id, 'accepted' from profiles a, profiles b where a.nickname = $1 and b.nickname = $2", names);
  const chat = (page: Page, name: string) => page.getByRole("region", { name: `Chat with ${name}` });
  const write = async (page: Page, name: string, text: string) => {
    await chat(page, name).getByRole("textbox").fill(text);
    await chat(page, name).getByRole("textbox").press("Enter");
  };

  await ash.getByRole("button", { name: `Message ${names[1]}` }).click();
  await write(ash, names[1], "psst");
  await expect(chat(birch, names[0]).getByText("psst")).toBeVisible({ timeout: 20_000 }); // Opens by itself.
  await write(birch, names[0], "what's up?");
  await expect(chat(ash, names[1]).getByText("what's up?")).toBeVisible();
  await expect(chat(ash, names[1]).getByRole("textbox")).toHaveValue("");
  await ash.screenshot({ path: "test-results/friend-chat.png" });

  // Folded, opened and closed. A closed one comes back with the next message, not with an old one.
  await chat(ash, names[1]).getByRole("button", { expanded: true }).click();
  await expect(chat(ash, names[1]).getByRole("textbox")).toHaveCount(0);
  await chat(ash, names[1]).getByRole("button", { expanded: false }).click();
  await expect(chat(ash, names[1]).getByText("what's up?")).toBeVisible();
  await chat(ash, names[1]).getByRole("button", { name: /Close/ }).click();
  await ash.waitForTimeout(6_000);
  await expect(chat(ash, names[1])).toHaveCount(0);
  await write(birch, names[0], "still there?");
  await expect(chat(ash, names[1]).getByText("still there?")).toBeVisible({ timeout: 20_000 });

  // On a phone it doesn't cover the page by itself.
  await ash.setViewportSize({ width: 375, height: 700 });
  await chat(ash, names[1]).getByRole("button", { name: /Close/ }).click();
  await write(birch, names[0], "one for later");
  const friends = ash.getByRole("region", { name: "Friends" });
  await expect(friends.getByText("New", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(chat(ash, names[1])).toHaveCount(0);
  await friends.scrollIntoViewIfNeeded();
  await ash.screenshot({ path: "test-results/friend-chat-new.png" });
  await friends.getByRole("button", { name: `Message ${names[1]}` }).click();
  await expect(chat(ash, names[1]).getByText("one for later")).toBeVisible();
  await expect(friends.getByText("New", { exact: true })).toHaveCount(0);
  await ash.screenshot({ path: "test-results/friend-chat-phone.png" });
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
  await expect(ash.getByRole("link", { name: /Public chat/ })).toBeVisible();
  await expect(ash.getByRole("link", { name: /Public voice/ })).toHaveCount(0);
  await expect(ash.getByRole("link", { name: "Meet someone by voice" })).toHaveCount(0);
});

test("messages can be liked with the heart or a double click", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Night Owls/ }).first().click();
  const text = `Like me ${Date.now()}`;
  await say(ash, text);
  const row = (page: Page) => page.getByText(text, { exact: true }).locator("..");
  await expect(row(ash)).toBeVisible();
  await expect(row(ash).getByRole("button", { name: /^Like/ })).toHaveCount(0); // Not your own.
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
  await ash.waitForTimeout(3_000); // Until the message is saved, which draws it again.
  const tipIsLast = async () => (await tip.boundingBox())!.y > (await chat.getByText("Anyone here?").boundingBox())!.y;
  expect(await tipIsLast()).toBe(false);
  await ash.clock.fastForward("10:00");
  await expect.poll(tipIsLast).toBe(true);
  await expect(tip).toHaveCount(1);
  await ash.setViewportSize({ width: 375, height: 700 });
  await ash.screenshot({ path: "test-results/guest-tip.png" });
});

test("people in a room can vote someone out", async ({ guest }) => {
  const [ash, birch, cedar] = [await guest("Ash"), await guest("Birch"), await guest("Cedar")];
  const enter = (page: Page) => page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Courtroom/ }).click();
  const vote = (page: Page) => page.getByRole("region", { name: "Vote to kick" });
  const start = async (page: Page, name: string) => {
    await page.getByRole("region", { name: "People here" }).getByRole("button", { name }).click();
    await page.getByRole("button", { name: "Vote to kick" }).click();
  };
  for (const page of [ash, birch]) await enter(page);
  await expect(ash.getByText("2 here")).toBeVisible();
  await start(ash, "Birch");
  await expect(ash.getByText("Kicking someone needs at least 3 people in the room.")).toBeVisible();
  await ash.getByRole("button", { name: "Cancel" }).click();

  await enter(cedar);
  await expect(ash.getByText("3 here")).toBeVisible();
  await start(ash, "Cedar");
  await expect(vote(ash)).toContainText("Kick Cedar?");
  await expect(vote(ash)).toContainText("1 of 2 votes needed · You voted to kick");
  await expect(vote(ash).getByRole("button")).toHaveCount(0);
  await expect(vote(birch).getByRole("button", { name: "Keep" })).toBeVisible();
  await cedar.waitForTimeout(3_000);
  await expect(vote(cedar)).toHaveCount(0);
  await birch.screenshot({ path: "test-results/vote.png" });
  await birch.setViewportSize({ width: 375, height: 667 });
  await birch.screenshot({ path: "test-results/vote-phone.png" });

  await vote(birch).getByRole("button", { name: "Kick" }).click();
  for (const page of [ash, birch]) await expect(vote(page)).toContainText("Cedar was kicked");
  await expect(cedar.getByText("You were voted out of this room. Try again in 10 minutes.")).toBeVisible();
  await cedar.screenshot({ path: "test-results/voted-out.png" });
  await expect(ash.getByText("2 here")).toBeVisible();
  await expect(vote(ash)).toHaveCount(0);
  await cedar.getByRole("link", { name: "All rooms" }).click();
  await enter(cedar);
  await expect(cedar.getByText("You were voted out of this room.")).toBeVisible();
});

test("people in a room can be mentioned", async ({ guest }) => {
  const [ash, birch, bilal] = [await guest("Ash"), await guest("Birch"), await guest("Bilal")];
  for (const page of [ash, birch, bilal]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Night Owls/ }).click();
  await expect(ash.getByText("3 here")).toBeVisible();
  const box = ash.getByLabel("Message", { exact: true });
  const names = ash.getByRole("listbox", { name: "People to mention" });
  await box.pressSequentially("hey @");
  await expect(names.getByRole("option")).toHaveCount(2);
  await box.pressSequentially("bi");
  await ash.setViewportSize({ width: 375, height: 700 });
  await ash.screenshot({ path: "test-results/mention-list.png" });
  await box.pressSequentially("r");
  await expect(names.getByRole("option")).toHaveText(["Birch"]);
  await box.press("Enter");
  await expect(box).toHaveValue("hey @Birch ");
  await expect(names).toHaveCount(0);
  await birch.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await box.pressSequentially("look");
  await box.press("Enter");
  await expect(birch).toHaveTitle("Ash mentioned you · Stroll", { timeout: 20_000 });
  for (const page of [ash, birch, bilal]) await expect(page.getByRole("log").locator("strong", { hasText: "@Birch" })).toBeVisible();
  await birch.setViewportSize({ width: 375, height: 700 });
  await birch.screenshot({ path: "test-results/mentioned.png" });

  // From the person's own menu, for phones.
  await ash.getByRole("region", { name: "People here" }).getByRole("button", { name: "Bilal" }).click();
  await ash.getByRole("button", { name: "Mention", exact: true }).click();
  await expect(box).toHaveValue("@Bilal ");
  await expect(box).toBeFocused();
  await box.pressSequentially("you too");
  await box.press("Enter");
  await expect(bilal.getByRole("log").locator("strong", { hasText: "@Bilal" })).toBeVisible();

  // Closing the list leaves what was typed alone.
  await box.pressSequentially("@b");
  await box.press("Escape");
  await expect(names).toHaveCount(0);
  await box.press("Enter");
  await expect(birch.getByRole("log").getByText("@b", { exact: true })).toBeVisible();
});

test("a message has a menu to reply, mention, like and copy", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Night Owls/ }).click();
  await expect(ash.getByText("2 here")).toBeVisible();
  await say(birch, "who likes tea?");
  const box = ash.getByLabel("Message", { exact: true });
  const tea = ash.getByRole("log").locator("p[dir]", { hasText: "who likes tea?" });
  const menu = ash.getByRole("dialog", { name: "Message options" });
  const pick = async (name: string) => {
    await tea.click({ button: "right" });
    await menu.getByRole("button", { name, exact: true }).click();
    await expect(menu).toHaveCount(0);
  };

  await tea.click({ button: "right" });
  await expect(menu.getByRole("button")).toHaveText(["Reply", "Mention", "Like", "Copy", "Block or report"]);
  await ash.screenshot({ path: "test-results/message-menu.png" });
  await ash.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await pick("Reply");
  await expect(box).toBeFocused();
  await expect(ash.getByText("Replying to Birch")).toBeVisible();
  await box.press("Escape");
  await expect(ash.getByText("Replying to Birch")).toHaveCount(0);
  await pick("Reply");
  await ash.screenshot({ path: "test-results/replying.png" });
  await box.pressSequentially("me!");
  await box.press("Enter");
  await expect(ash.getByText("Replying to Birch")).toHaveCount(0);
  const quote = birch.getByRole("button", { name: "Reply to you: who likes tea?" });
  await expect(quote).toBeVisible();
  await quote.click();
  await birch.screenshot({ path: "test-results/replied.png" });

  // The button beside the heart, on your own messages too.
  await tea.locator("..").getByRole("button", { name: "Reply" }).click();
  await expect(ash.getByText("Replying to Birch")).toBeVisible();
  await expect(box).toBeFocused();
  await ash.getByRole("button", { name: "Cancel reply" }).click();
  await ash.getByRole("log").locator("p[dir]", { hasText: "me!" }).locator("..").getByRole("button", { name: "Reply" }).click();
  await expect(ash.getByText("Replying to yourself")).toBeVisible();
  await ash.getByRole("button", { name: "Cancel reply" }).click();

  await pick("Like");
  await expect(birch.getByRole("img", { name: "1 like" })).toBeVisible();
  await pick("Mention");
  await expect(box).toHaveValue("@Birch ");
  await expect(box).toBeFocused();
  await ash.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await pick("Copy");
  expect(await ash.evaluate(() => navigator.clipboard.readText())).toBe("who likes tea?");
  await pick("Block or report");
  await expect(ash.getByRole("button", { name: "Report", exact: true })).toBeVisible();
});

test("holding a message on a phone opens its menu", async ({ guest, browser }) => {
  const birch = await guest("Birch");
  const context = await browser.newContext({ viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true });
  const ash = await context.newPage();
  await ash.goto("/");
  await ash.getByLabel("Nickname").fill("Ash");
  await ash.getByLabel("I'm 18 or older").check();
  await ash.getByRole("button", { name: "Start strolling" }).click();
  for (const page of [ash, birch]) await page.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Night Owls/ }).click();
  await say(birch, "hold me");
  const message = ash.getByRole("log").locator("p[dir]", { hasText: "hold me" });
  await expect(message).toBeVisible();
  const { x, y, width, height } = (await message.boundingBox())!;
  const at = { x: x + width / 2, y: y + height / 2 };
  const touch = await context.newCDPSession(ash);
  const menu = ash.getByRole("dialog", { name: "Message options" });

  // Moving the finger is scrolling.
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: at.x, y: at.y - 40 }] });
  await ash.waitForTimeout(700);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(menu).toHaveCount(0);

  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
  await expect(menu).toBeVisible();
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await ash.waitForTimeout(500);
  await expect(menu).toBeVisible(); // Letting go doesn't close it, or choose anything.
  await ash.screenshot({ path: "test-results/message-menu-phone.png" });
  await menu.getByRole("button", { name: "Reply" }).tap();
  await expect(ash.getByText("Replying to Birch")).toBeVisible();
  await ash.screenshot({ path: "test-results/replying-phone.png" });
  await ash.goto("about:blank");
  await context.close();
});
