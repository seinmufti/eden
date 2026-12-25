// Shows how many people came and how far they got. `npm run visits` asks the live database.
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows } = await client.query("select * from public.visit_days order by day desc, from_meta desc limit 28");
  if (rows.length) console.table(rows.map(({ from_meta, ...row }) => ({ from: from_meta ? "Instagram/Facebook" : "Elsewhere", ...row })));
  else console.log("No visits yet.");
} finally {
  await client.end();
}
