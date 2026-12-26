// Shows everyone on Stroll that an update is on the way, until it is over. Run it just
// before a big release, and again if the release takes longer:
// `npm run updating -- 90` for 90 seconds. It's never less than a minute.
import pg from "pg";

const seconds = Math.max(60, Number(process.argv[2]) || 60);
const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not set");
const client = new pg.Client({ connectionString });
await client.connect();
await client.query("update public.upkeep set updating_until = now() + $1 * interval '1 second'", [seconds]);
await client.end();
console.log(`The update screen shows for ${seconds} seconds.`);
