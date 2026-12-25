# Stroll

A place to bump into strangers: public topic rooms plus random 1-on-1 matching, by text and voice. Adults only.

Built with Next.js, plain Postgres and LiveKit (voice).

## Run it

`npm install`, then `npm run dev:local`, then open http://localhost:3000. No accounts needed: it uses a small database on your computer, kept in `.local-db`. To start over, stop it and delete that folder. Open a private window to be a second person.

## How it works

- Browsers only talk to Stroll's server. `src/app/api/call/route.ts` lists everything they may do.
- The rules live in database functions (`db/migrations`), which check who is asking every time.
- A guest is a signed cookie. Clearing cookies makes someone a new person.
- Open rooms ask for news every two seconds.
- Registering and logging in both use a code sent by email (`src/lib/email.ts`). Only people with an account can have friends.
- `public/mic-gate.js` runs on the audio thread and sends the microphone only while it is loud enough.

## Hosting

Stroll is served at nordlyssolutions.com/stroll. It is its own Vercel project, built with the base path `/stroll`, and the `nordlys` repo passes that path to it (`src/data/hosted-routes.ts` and `src/proxy.ts` there). Locally it runs at the root.

It needs `DATABASE_URL` (any Postgres) and `SESSION_SECRET`; `.env.example` explains them all. It deploys with `vercel deploy --prod`. The database is Neon, added through Vercel, and `.env.local` points at that live database, so use `npm run dev:local` for trying things out.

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
