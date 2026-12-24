# Eden

Meet strangers by voice and text: public topic rooms plus random 1-on-1 matching. Adults only.

Built with Next.js, Supabase (data, sign-in, live text) and LiveKit (voice).

## Set up

1. `npm install`
2. Create a Supabase project. Turn on **Anonymous sign-ins** under Authentication > Sign In / Providers.
3. Run the files in `supabase/migrations` in order, in the Supabase SQL editor.
4. Create a Cloudflare Turnstile widget and allow `localhost`. Put its secret in Supabase under Authentication > Attack Protection, and its site key in `.env.local`.
5. Copy `.env.example` to `.env.local` and fill it in.
6. `npm run dev`, then open http://localhost:3000

## Hosting

Eden is served at nordlyssolutions.com/eden. It is its own Vercel project, built with the base path `/eden`, and the `nordlys` repo passes that path to it (`src/data/hosted-routes.ts` and `src/proxy.ts` there). Locally it runs at the root.

## Checks

- `npm test` runs the migrations and access rules against a temporary local Postgres. No Supabase project needed.
- `npm run typecheck`, `npm run lint`, `npm run build`
