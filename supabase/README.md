# Family sync

Lives in Dayo's harbour Supabase project, in its own `lumo` schema. The app calls one edge function, `lumo-sync`, which runs one database function, `public.lumo_sync`.

- **No key is in this repo or in the app.** The database serves other apps, and this code is public. The edge function holds the key.
- **The family code is the only way in.** 16 characters, 80 bits, stored hashed. There is no way to list families.
- **Offline first.** Changes queue on the device. The newest change to a thing wins, and deletes travel.
- **Limits.** 200 families, 50,000 things each, 200 a call.
- `scripts/sync-live.mjs` checks the real thing on every release with a family it then deletes.
