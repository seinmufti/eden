import { expect } from "@playwright/test";
import { lookForText, openRooms, pair, say, sql, test } from "./people";
import { enterCode, newName, PASSWORD, unique } from "./register";

// Everything that uses the matching queue stays in this file: there is only
// one queue, and tests in a file run one after another.

test.beforeAll(() => openRooms(["Gaming"]));
test.beforeEach(() => sql("delete from match_queue"));

test("strangers match, chat, press Next and never get the same person straight back", async ({ guest }) => {
  const [ash, birch, cedar] = [await guest("Ash"), await guest("Birch"), await guest("Cedar")];
  await pair(ash, birch);
  await expect(ash.getByRole("heading", { name: "Birch" })).toBeVisible();
  await say(ash, "hi stranger");
  await expect(birch.getByText("hi stranger")).toBeVisible();
  await cedar.screenshot({ path: "test-results/meet.png" });

  await ash.getByRole("button", { name: "Next", exact: true }).click();
  await expect(birch.getByText("This conversation has ended.")).toBeVisible();
  await birch.getByRole("button", { name: "Next", exact: true }).click();
  for (const page of [ash, birch]) await expect(page.getByRole("heading", { name: "Looking for someone…" })).toBeVisible();

  await lookForText(cedar);
  await expect(cedar.getByRole("heading", { name: "Ash" })).toBeVisible();
  await expect(birch.getByRole("heading", { name: "Looking for someone…" })).toBeVisible();

  await expect(ash.getByRole("heading", { name: "Cedar" })).toBeVisible();
  await cedar.close();
  await expect(ash.getByText("This conversation has ended.")).toBeVisible();

  // Stop goes home and ends the search; the button always starts a new one.
  // People who just met aren't paired again straight away, so pretend they passed.
  await sql("update rooms set ended_at = ended_at - interval '11 minutes' where kind = 'match'");
  await ash.getByRole("link", { name: "Stop", exact: true }).click();
  await ash.getByRole("link", { name: "Meet someone by text" }).click();
  await expect(ash.getByRole("heading", { name: "Birch" })).toBeVisible();
  await expect(birch.getByRole("heading", { name: "Ash" })).toBeVisible();
  await ash.getByRole("link", { name: "Stop", exact: true }).click();
  await expect(birch.getByText("This conversation has ended.")).toBeVisible();
  await birch.getByRole("button", { name: "Next", exact: true }).click();
  await expect(birch.getByRole("heading", { name: "Looking for someone…" })).toBeVisible();
  await birch.getByRole("link", { name: "Stop looking" }).click();
  await expect(ash.getByRole("region", { name: "Rooms" })).toBeVisible();
  await expect.poll(async () => (await sql("select 1 from match_queue")).length).toBe(0);
});

test("someone whose page reloaded can meet the same person again", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  await pair(ash, birch);
  await say(ash, "before the reload");
  await expect(birch.getByText("before the reload")).toBeVisible();
  await birch.reload();
  await expect(ash.getByText("This conversation has ended.")).toBeVisible();
  await ash.getByRole("button", { name: "Next", exact: true }).click();
  await expect(ash.getByRole("heading", { name: "Birch" })).toBeVisible();
  await expect(birch.getByRole("heading", { name: "Ash" })).toBeVisible();
  await expect(birch.getByText("before the reload")).toHaveCount(0);
});

test("a report reaches an admin, whose ban takes effect at once", async ({ guest }) => {
  const [ash, birch, warden] = [await guest("Ash"), await guest("Thorn"), await guest("Warden")];
  await ash.goto("/admin");
  await expect(ash.getByText("This page could not be found")).toBeVisible();

  await pair(ash, birch);
  await say(birch, "a nasty threat");
  await expect(ash.getByText("a nasty threat")).toBeVisible();
  await ash.getByRole("button", { name: "Block or report" }).click();
  await ash.getByRole("button", { name: "Report", exact: true }).click();
  await ash.getByLabel("Harassment or threats").check();
  await ash.getByRole("button", { name: "Send report" }).click();
  await expect(ash.getByText("Report sent.")).toBeVisible();

  await sql("update profiles set is_admin = true where nickname = 'Warden'");
  await warden.reload();
  await warden.getByRole("link", { name: "Admin", exact: true }).click();
  await expect(warden.getByRole("heading", { name: "Overview" })).toBeVisible();
  await warden.screenshot({ path: "test-results/admin-overview.png", fullPage: true });
  await warden.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Reports 1" }).click();
  await expect(warden.getByRole("heading", { name: "Thorn" })).toBeVisible();
  await warden.getByText("Messages before the report (1)").click();
  await warden.screenshot({ path: "test-results/admin-reports.png" });
  await expect(warden.getByRole("article").getByText("a nasty threat")).toBeVisible();
  await warden.getByLabel(/^Reason/).fill("Threatening people");
  await warden.getByRole("button", { name: "Ban", exact: true }).click();
  await expect(warden.getByText("Nothing to review.")).toBeVisible();

  await expect(birch.getByRole("heading", { name: "You're banned from Stroll" })).toBeVisible();
  await expect(birch.getByText("Threatening people")).toBeVisible();

  await warden.goto("/admin/archive");
  await warden.getByRole("button", { name: "Ash and Thorn" }).click();
  await expect(warden.getByRole("region", { name: "Ash and Thorn" }).getByText("a nasty threat")).toBeVisible();
  await expect(warden.getByText("Thorn was banned")).toBeVisible();
  await warden.screenshot({ path: "test-results/chats.png", fullPage: true });
  await expect(ash.getByText("This conversation has ended.")).toBeVisible();
});

test("an admin watches the active chats", async ({ guest }) => {
  test.setTimeout(100_000);
  const [ash, birch, watcher] = [await guest("Ash"), await guest("Juniper"), await guest("Watcher")];
  await sql("update profiles set is_admin = true where nickname = 'Watcher'");
  await pair(ash, birch);
  await watcher.goto("/admin/active");
  const active = watcher.getByRole("main");
  await expect(active.getByText("Ash and Juniper")).toBeVisible();
  await say(birch, "said while watching");
  await expect(active.getByText("said while watching")).toBeVisible(); // By itself.

  // Reading further up isn't disturbed by what comes in.
  await sql("insert into messages (room_id, author_name, body) select r.id, 'Ash', 'line ' || n from rooms r, generate_series(1, 40) n where r.kind = 'match' and r.ended_at is null");
  await expect(active.getByText("line 40")).toBeInViewport();
  await active.getByText(/line 10$/).scrollIntoViewIfNeeded();
  const place = async () => Math.round((await active.getByText(/line 10$/).boundingBox())!.y);
  const before = await place();
  await say(birch, "one more");
  await expect(active.getByText("one more")).toHaveCount(1);
  expect(Math.abs((await place()) - before)).toBeLessThan(3);

  // A new chat waits, and an ended one holds its place.
  await sql("with a as (insert into rooms (kind, match_mode) values ('match', 'text') returning id) insert into messages (room_id, author_name, body) select id, 'Hazel', 'fresh one' from a");
  await sql("with a as (insert into rooms (kind, match_mode) values ('match', 'text') returning id) insert into messages (room_id, author_name, body) select id, 'Hazel', 'fresh long ' || n from a, generate_series(1, 40) n");
  await expect(watcher.getByText("2 new chats")).toBeVisible();
  await expect(active.getByText("fresh one")).toHaveCount(0);
  await birch.getByRole("button", { name: "Next", exact: true }).click();
  await expect(watcher.getByText("2 new chats, 1 ended chat")).toBeVisible();
  await expect(active.getByText("Conversation ended, now in the archive")).toBeVisible();
  await expect(active.getByText("one more")).toHaveCount(1);
  await watcher.screenshot({ path: "test-results/active-chats.png", fullPage: true });
  await watcher.getByRole("button", { name: "Show" }).click();
  await expect(active.getByText("fresh one")).toBeVisible();
  await expect(active.getByText("Ash and Juniper")).toHaveCount(0);
  const sizes = await active.getByRole("region").evaluateAll((cards) => cards.map((card) => `${card.clientWidth}x${card.clientHeight}`));
  expect(sizes).toHaveLength(2);
  expect(new Set(sizes).size).toBe(1); // One message or forty.
  await watcher.screenshot({ path: "test-results/same-size.png" });
  await expect(watcher.getByRole("button", { name: "Show" })).toHaveCount(0);
  await sql("delete from rooms where id in (select room_id from messages where body like 'fresh %')");

  // More than a page of older ones.
  await sql("update upkeep set review_from = now() - interval '1 day'");
  await sql("insert into rooms (kind, match_mode, created_at, ended_at) select 'match', 'text', now() - n * interval '1 minute', now() from generate_series(20, 80) n");
  await watcher.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Archive" }).click();
  const chats = watcher.getByRole("region", { name: "Chats" });
  await expect(chats.getByText("Ash and Juniper")).toBeVisible();
  await watcher.getByRole("link", { name: "Next" }).click();
  await expect(chats.getByText("Ash and Juniper")).toBeHidden();
  await expect(chats.getByText("Nobody left")).not.toHaveCount(0);
  await watcher.getByRole("link", { name: "Previous" }).click();
  await expect(chats.getByText("Ash and Juniper")).toBeVisible();
  const lengths = () => chats.locator("tbody tr td:nth-child(4)").first();
  await chats.getByRole("link", { name: "Length" }).click();
  await expect(lengths()).toHaveText(/^80 min/);
  await watcher.screenshot({ path: "test-results/admin-sorted.png" });
  await chats.getByRole("link", { name: "Length" }).click();
  await expect(lengths()).toHaveText(/ s$/);
  await expect(lengths()).not.toHaveText(/min/);
  const written = chats.locator("tbody tr td:nth-child(5)").first();
  await chats.getByRole("link", { name: "Messages" }).click();
  await expect(written).not.toHaveText("0");
  await watcher.screenshot({ path: "test-results/admin-messages.png" });
  await chats.getByRole("link", { name: "Messages" }).click();
  await expect(written).toHaveText("0");
  await chats.getByRole("link", { name: "Started" }).click();
  await chats.getByRole("button", { name: "Ash and Juniper" }).click();
  await watcher.setViewportSize({ width: 375, height: 700 });
  await expect(watcher.getByRole("region", { name: "Ash and Juniper" }).getByText("said while watching")).toBeVisible();
  await expect(chats.getByText("Juniper left")).toBeVisible();
  await expect(chats.getByText("Conversation ended")).toBeVisible();
  for (const page of ["archive", "active", "reports", "feedback", ""]) {
    if (page !== "archive") await watcher.goto(`/admin/${page}`);
    await expect(watcher.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await watcher.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await watcher.screenshot({ path: `test-results/phone-admin-${page || "overview"}.png` });
  }
});

test("fits a phone", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  await ash.setViewportSize({ width: 375, height: 700 });
  const fits = () => ash.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await fits()).toBe(true);
  await ash.screenshot({ path: "test-results/phone-home.png" });
  await ash.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Gaming/ }).click();
  await birch.getByRole("region", { name: "Rooms" }).getByRole("link", { name: /Gaming/ }).click();
  await say(birch, "Anyone else up late tonight?");
  await expect(ash.getByText("Anyone else up late tonight?").last()).toBeVisible();
  expect(await fits()).toBe(true);
  await ash.screenshot({ path: "test-results/phone-room.png" });
  await birch.screenshot({ path: "test-results/desktop-room.png" });
  await pair(ash, birch);
  await birch.getByLabel("Message", { exact: true }).fill("Hi");
  await expect(ash.getByText("Birch is typing…")).toBeVisible();
  await ash.screenshot({ path: "test-results/phone-typing.png" });
  await say(birch, "Hi there!");
  await expect(ash.getByText("Hi there!")).toBeVisible();
  const emojis = ash.getByRole("group", { name: "Emojis" });
  const message = ash.getByLabel("Message", { exact: true });
  await message.fill("good one");
  await message.press("Home");
  await ash.getByRole("button", { name: "Emojis" }).click();
  await emojis.getByRole("button", { name: "😂" }).click();
  await emojis.getByRole("button", { name: "🔥" }).click();
  await expect(message).toHaveValue("😂🔥good one");
  expect(await fits()).toBe(true);
  await ash.screenshot({ path: "test-results/phone-emojis.png" });
  await message.fill("");
  await emojis.getByRole("button", { name: "❤️" }).click();
  await ash.getByRole("button", { name: "Send" }).click();
  await expect(birch.getByText("❤️", { exact: true })).toBeVisible();
  await message.press("Escape");
  await expect(emojis).toHaveCount(0);
  expect(await fits()).toBe(true);
  const name = await ash.getByRole("heading", { name: "Birch" }).boundingBox();
  expect(name!.width).toBeGreaterThan(100);
  await ash.screenshot({ path: "test-results/phone-match.png" });
});

test("a quiet bot keeps someone company, once, until a real person turns up", async ({ guest }) => {
  test.setTimeout(100_000);
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  const searching = ash.getByRole("heading", { name: "Looking for someone…" });
  const bot = ash.getByRole("heading", { name: "Quiet dude" });
  await ash.setViewportSize({ width: 375, height: 667 });
  await lookForText(ash);
  await expect(searching).toBeVisible();
  await expect(bot).toBeVisible();
  await expect(ash.getByText("Still looking for someone…")).toBeVisible();
  await expect(ash.getByRole("log").getByText("You can add friends as a guest.")).toBeVisible();
  await say(ash, "anyone there?");
  await expect(ash.getByText("anyone there?")).toBeVisible();
  await ash.screenshot({ path: "test-results/quiet-dude.png" });
  await lookForText(birch);
  await expect(ash.getByRole("heading", { name: "Birch" })).toBeVisible();
  await expect(birch.getByRole("heading", { name: "Ash" })).toBeVisible();
  await expect(birch.getByText("anyone there?")).toHaveCount(0);
  await birch.close();

  await ash.getByRole("button", { name: "Next", exact: true }).click();
  await expect(bot).toBeVisible();
  await ash.getByRole("button", { name: "Next", exact: true }).click();
  await expect(searching).toBeVisible();
  await expect(ash.getByText("Everyone's sleeping")).toBeVisible({ timeout: 25_000 });
  await expect(bot).toHaveCount(0);
  await ash.screenshot({ path: "test-results/asleep.png" });
  await ash.goto("/"); // A new visit, so he may come again.
  await ash.getByRole("link", { name: "Meet someone by voice" }).click();
  await expect(bot).toBeVisible();
  await expect(ash.getByText("Muted")).toBeVisible();
  await ash.setViewportSize({ width: 1280, height: 720 });
  await ash.screenshot({ path: "test-results/quiet-dude-voice.png" });
  await ash.getByRole("link", { name: "Stop", exact: true }).click();
  await expect.poll(async () => (await sql("select 1 from match_queue")).length).toBe(0);
});

test("a guest who makes a friend in a match can register without leaving it", async ({ guest }) => {
  const [dill, elm] = [await guest("Dill"), await guest("Elm")];
  await pair(dill, elm);
  await dill.getByRole("button", { name: "Add, block or report" }).click();
  await dill.getByRole("button", { name: "Add friend" }).click();
  await dill.getByRole("button", { name: "Cancel" }).click();
  const request = elm.getByRole("log").getByRole("list", { name: "Friend requests" });
  for (const page of [dill, elm]) await expect(page.getByRole("log").getByText("You can add friends as a guest.")).toBeVisible();
  await expect(request.getByText("Dill wants to be friends")).toBeVisible({ timeout: 5_000 });
  await elm.setViewportSize({ width: 375, height: 700 });
  await elm.screenshot({ path: "test-results/request-in-chat.png" });
  await request.getByRole("button", { name: "Ignore" }).click();
  await expect(request).toHaveCount(0);
  await dill.getByRole("button", { name: "Add, block or report" }).click();
  await dill.getByRole("button", { name: "Add friend" }).click();
  await dill.getByRole("button", { name: "Cancel" }).click();
  await request.getByRole("button", { name: "Accept" }).click();
  await expect(elm.getByRole("log").getByText("You and Dill are friends now")).toBeVisible();
  await expect(dill.getByRole("log").getByText("You and Elm are friends now")).toBeVisible({ timeout: 5_000 });
  await expect(elm.getByText("Create an account so you don't lose Dill.")).toBeVisible();
  await elm.screenshot({ path: "test-results/save-friends.png" });
  await elm.getByRole("button", { name: "Not now" }).click();
  await expect(elm.getByText("Create an account so you don't lose Dill.")).toHaveCount(0);

  const opened = dill.waitForEvent("popup");
  await dill.getByRole("link", { name: "Create account" }).click();
  const register = await opened;
  await register.waitForLoadState("networkidle"); // Its buttons only work once the page has loaded.
  await enterCode(register, unique("dill"));
  const name = newName("dill");
  await register.getByLabel("Username").fill(name);
  await register.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await register.getByRole("button", { name: "Create account" }).click();
  await expect(register.getByRole("region", { name: "Friends" }).getByText("Elm")).toBeVisible();
  await dill.bringToFront();
  await expect(dill.getByText("Create an account so you don't lose Elm.")).toHaveCount(0, { timeout: 15_000 });
  await say(dill, "Still here");
  await expect(elm.getByText("Still here")).toBeVisible();
});
