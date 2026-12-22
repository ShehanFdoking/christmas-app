# Holiday Room

Holiday Room is a Vite + React app. Room membership and shared game data are stored in Supabase so members can join from different phones.

The roster, scoreboard, planning data, tree race, Snakes & Ladders, and Grinch game synchronize across devices. Grinch roles and ballots are stored separately from shared room data: each enrolled phone can read only its own role and vote, enforced by Supabase row-level security. The stolen gift remains hidden until the round result.

Group, solo, and couples modes all use the Christmas-themed Snakes & Ladders board. Group and couples races use enrolled room members, and standalone solo play is saved on the current device. Solo races pit the player against Santa Bot, whose delayed roll and result are shown after each player turn. Each game card has a browser voice guide with play/mute controls. In room games, only the enrolled member whose turn is active can spin or roll.

## Local development

1. Install dependencies with `npm install`.
2. Create a Supabase project and enable **Anonymous Sign-Ins** under Authentication providers.
3. Run `supabase/schema.sql` in the Supabase SQL Editor.
4. Run `supabase/grinch_private_roles.sql` in the same project to enable private, cross-phone Grinch games.
5. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the Supabase project API settings.
6. Start with `npm run dev`.

If the app reports that `public.rooms` is missing from the schema cache, run the full SQL file in the SQL Editor for the same project referenced by `VITE_SUPABASE_URL`, wait for the query to finish successfully, and retry. The script refreshes PostgREST's schema cache after creating the tables.

The browser anon key is intended to be public. Never put a Supabase service-role key in a `VITE_` variable or commit credentials.

## Vercel

Import this GitHub repository into Vercel as a Vite project. Set the same `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` environment variables in the Vercel project settings, then redeploy.

Vercel builds with `npm run build` and serves `dist/`. Room creation, enrollment, realtime updates, and private Grinch games require the Supabase project setup above.
