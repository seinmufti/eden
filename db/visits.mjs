// Shows how many people came, how far they got, and how 1-on-1 chats went.
// `npm run visits` asks the live database.
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const visits = await client.query("select * from public.visit_days order by day desc, from_meta desc limit 28");
  console.log("Visitors");
  console.table(visits.rows.map(({ from_meta, ...row }) => ({ from: from_meta ? "Instagram/Facebook" : "Elsewhere", ...row })));
  const matches = await client.query("select * from public.match_days order by day desc, mode limit 28");
  console.log("1-on-1 chats");
  console.table(matches.rows);
} finally {
  await client.end();
}
