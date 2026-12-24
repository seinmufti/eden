import { expect } from "@playwright/test";
import { say, sql, test } from "./people";

// Each test uses its own room, because these run alongside the matching tests.
test.beforeEach(() =>
  sql("delete from messages m using rooms r where r.id = m.room_id and r.name in ('The Porch', 'Night Owls')"),
);

test("two people talk in a room and see each other come and go", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  await ash.getByRole("link", { name: /The Porch/ }).click();
  await expect(ash.getByText("Just you here")).toBeVisible();
  await birch.getByRole("link", { name: /The Porch/ }).click();
  await expect(ash.getByText("2 here")).toBeVisible();

  await say(ash, "hello <b>there</b>");
  await expect(birch.getByText("hello <b>there</b>")).toBeVisible();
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

test("blocking hides someone in a room and can be undone", async ({ guest }) => {
  const [ash, birch] = [await guest("Ash"), await guest("Birch")];
  for (const page of [ash, birch]) await page.getByRole("link", { name: /Night Owls/ }).click();
  await say(birch, "annoying message");
  await expect(ash.getByText("annoying message")).toBeVisible();
  await ash.getByRole("log").getByRole("button", { name: "Birch" }).click();
  await ash.getByRole("button", { name: "Block", exact: true }).click();
  await expect(ash.getByText("annoying message")).toHaveCount(0);
  await say(birch, "still here");
  await say(ash, "peace");
  await expect(ash.getByText("peace")).toBeVisible();
  await expect(ash.getByText("still here")).toHaveCount(0);

  await ash.getByRole("link", { name: "All rooms" }).click();
  await ash.getByText("Blocked people (1)").click();
  await ash.getByRole("button", { name: "Unblock" }).click();
  await expect(ash.getByText("Blocked people")).toHaveCount(0);
});

test("voice stays out of sight until it is set up", async ({ guest }) => {
  test.skip(Boolean(process.env.LIVEKIT_URL), "LiveKit is set up");
  const ash = await guest("Ash");
  await ash.getByRole("link", { name: /Big Questions/ }).click();
  await expect(ash.getByText("Just you here")).toBeVisible();
  await expect(ash.getByRole("button", { name: "Join voice" })).toHaveCount(0);
  await ash.goto("/meet");
  await expect(ash.getByRole("button", { name: "Find someone" })).toBeVisible();
  await expect(ash.getByText("Voice", { exact: true })).toHaveCount(0);
});
