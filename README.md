# Eden

Meet strangers by voice and text: public topic rooms plus random 1-on-1 matching. Adults only.

Built with Next.js, Supabase (data, sign-in, live text) and LiveKit (voice).

## Try it without any accounts

`npm install`, then `npm run dev:local`, then open http://localhost:3000. This uses a small database on your computer, kept in `.local-db`. To start over, stop it and delete that folder. Voice needs LiveKit keys in `.env.local`.

## Set up for real

1. Create a Supabase project. Turn on **Anonymous sign-ins** under Authentication > Sign In / Providers.
2. Run the files in `supabase/migrations` in order, in the Supabase SQL editor.
3. Create a Cloudflare Turnstile widget and allow `localhost`. Put its secret in Supabase under Authentication > Attack Protection, and its site key in `.env.local`.
4. Create a LiveKit Cloud project for voice.
5. Copy `.env.example` to `.env.local` and fill it in.
6. `npm run dev`

### Make yourself a moderator

Enter Eden, then find your row and set it in the Supabase SQL editor:

```sql
select id, nickname, created_at from profiles order by created_at desc limit 20;
update profiles set is_admin = true where id = 'your id';
```

Nicknames aren't unique, so go by the id. A guest is tied to one browser: clearing its cookies loses the moderator role with it.

## Hosting

Eden is served at nordlyssolutions.com/eden. It is its own Vercel project, built with the base path `/eden`, and the `nordlys` repo passes that path to it (`src/data/hosted-routes.ts` and `src/proxy.ts` there). Locally it runs at the root.

## Checks

- `npm test` runs the database rules and functions on a temporary local Postgres.
- `npm run test:e2e` drives several people at once through the app in Chrome, against the same local backend as `dev:local`.
- `npm run typecheck`, `npm run lint`, `npm run build`
