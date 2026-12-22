# Holiday Room

Holiday Room is a Vite + React app. Room membership and shared game data are stored in Supabase so members can join from different phones.

The roster, scoreboard, planning data, tree race, and Snakes & Ladders games synchronize across devices. The Grinch secret-role, steal, save, and vote sequence is currently local to one device; keep that round on one device until private multiplayer role support is added.

Group, solo, and couples modes all use the Christmas-themed Snakes & Ladders board. Group and couples races use enrolled room members; standalone solo play is saved on the current device.

## Local development

1. Install dependencies with `npm install`.
2. Create a Supabase project and enable **Anonymous Sign-Ins** under Authentication providers.
3. Run `supabase/schema.sql` in the Supabase SQL Editor.
4. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the Supabase project API settings.
5. Start with `npm run dev`.

If the app reports that `public.rooms` is missing from the schema cache, run the full SQL file in the SQL Editor for the same project referenced by `VITE_SUPABASE_URL`, wait for the query to finish successfully, and retry. The script refreshes PostgREST's schema cache after creating the tables.

The browser anon key is intended to be public. Never put a Supabase service-role key in a `VITE_` variable or commit credentials.

## Vercel

Import this GitHub repository into Vercel as a Vite project. Set the same `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` environment variables in the Vercel project settings, then redeploy.

Vercel builds with `npm run build` and serves `dist/`. Room creation, enrollment, and realtime updates require the Supabase project setup above.
