# Stroll

A place to bump into strangers: public topic rooms plus random 1-on-1 matching, by text and voice. Adults only.

Built with Next.js, plain Postgres and LiveKit (voice).

## Run it

`npm install`, then `npm run dev`, then open http://localhost:3000. No accounts needed: it uses a small database on your computer, kept in `.local-db`. To start over, stop it and delete that folder. Open a private window to be a second person.

## How it works

- Browsers only talk to Stroll's server. `src/app/api/call/route.ts` lists everything they may do.
- The rules live in database functions (`db/migrations`), which check who is asking every time.
- A session is a random cookie whose hash is in the `sessions` table. A new password ends all of someone's sessions. A guest who clears cookies becomes a new person.
- Open rooms ask for news every two seconds.
- Registering and resetting a password use a code sent by email (`src/lib/email.ts`). Logging in uses a username or email and a password (`src/lib/password.ts`). Guests can have friends too. They keep them when they register or log in, and lose them when they log out.
- `public/mic-gate.js` runs on the audio thread and sends the microphone only while it is loud enough.

## Hosting

Stroll is served at stroll.chat by its own Vercel project. It used to be at nordlyssolutions.com/stroll (and /eden); the `nordlys` repo still passes those paths here, and `next.config.ts` sends them to stroll.chat.

It needs `DATABASE_URL` (any Postgres) and `SESSION_SECRET`; `.env.example` explains them all. It deploys with `vercel deploy --prod`. The database is Neon, added through Vercel, and `.env.local` points at that live database, for migrations only. `npm run dev` uses its own, and the app refuses to run in development on any database that isn't on this computer.

After adding a file to `db/migrations`, apply it with `npm run db:migrate`.

### Make yourself a moderator

Enter the app, then find your row and set it on the database:

```sql
select id, nickname, created_at from profiles order by created_at desc limit 20;
update profiles set is_admin = true where id = 'your id';
```

Nicknames aren't unique, so go by the id. Clearing that browser's cookies loses the role with it.

## Checks

- `npm test` runs the rules on a temporary local Postgres.
- `npm run test:e2e` drives several people at once through the app in Chrome.
- `npm run typecheck`, `npm run lint`, `npm run build`
