# Exhibition data: local JSON first, Supabase copy second

The exhibition runs entirely on the laptop. Supabase receives a copy of what is worth keeping, for reporting and
history. Nothing in the exhibition ever waits for Supabase.

## Where things are kept

| Data | Local (always) | Supabase (copy) |
|---|---|---|
| Live visitors, stations, queue, assignments, recovery | `backend/storage/processed/exhibition/state.json` | `exhibition_sessions` (latest state per visitor) |
| Every event | `exhibition/events.jsonl` | `exhibition_session_events` |
| Phase transitions (previous / new phase and station, trigger, played seconds, result) | on each visitor in `state.json` | `exhibition_session_events` (`event_type` = `TRANSITION_…`) |
| Each stay of a visitor on a PC | derived from the events | `exhibition_station_history` |
| Contact form after Phase 6 | `storage/processed/visitor_leads/contact-<id>.json` (next to the existing leads) | `exhibition_contacts` |
| What is synced | `exhibition/sync_outbox.json` | `exhibition_sync_status` |

Company and knowledge data stay where they are (Supabase, unchanged).

## One-time setup (5 minutes)

1. Open the Supabase dashboard for the project in `backend/.env` (`SUPABASE_URL`), then **SQL → New query**.
2. Paste the contents of `backend/supabase/migrations/20261202_exhibition_tables.sql` and press **Run**.
   - It only creates new `exhibition_*` tables, indexes, checks and an `updated_at` trigger; no existing table is
     touched.
   - It can be run again safely.
3. Restart the backend. Within a few seconds `/controller` shows **Supabase · N synced**. Anything recorded before
   the tables existed is sent then.

The backend could not create these tables itself: its service-role key works through the REST API, which cannot run
SQL DDL. That is why this step is manual.

## Configuration

| Variable (`backend/.env`) | Meaning |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Already set; used by the backend only, never sent to a browser. |
| `EXHIBITION_SUPABASE_SYNC` | Optional. `0` turns the cloud copy off; the local files are unaffected. Default: on when Supabase is configured. |
| `NEBULA_EXHIBITION_DIR` | Optional, for tests. Keeps a test backend's exhibition files away from the real ones. |

No credentials are needed in the frontend. The browser never talks to Supabase for exhibition data.

## How a record reaches Supabase

1. The session manager saves locally first (`state.json`, `events.jsonl`; the contact file).
2. The same event, transition or contact becomes an outbox item with a **stable UUID** (uuid5 of what it describes).
   The outbox is saved to disk at once, so it survives a restart.
3. A background task upserts pending items table by table, sessions first for the foreign keys, and marks them synced.
4. **On failure:**
   - **Network:** it retries with backoff, 5 s up to 2 min.
   - **Missing table:** every 5 min, with the message "run the migration" on `/controller`.
   - The admin can press **Retry**.
5. Because ids are stable and every write is an upsert, a retry never creates a duplicate row.

Each visitor's `exhibition_sync_status` row says whether everything about it is in Supabase.

## Security

- The service-role key stays in `backend/.env`. The frontend has no Supabase key for this data.
- **Row level security** is enabled on all five tables with **no policies** for `anon` / `authenticated`, and their
  privileges are revoked. Only the backend's service role can read or write them. In particular, visitor contact
  details are never readable with the public key.
- **Contact details** are visible in the admin history only (`/controller`, served to the laptop).
  - They never appear in the state shared with display PCs or employee phones.
  - Employees see only "contact details shared".
- **Contact submissions** are validated again on the server: required fields, email format, mobile number (Indian or
  international with the country code), area of interest from the fixed list, and consent.

## Checking

- `/controller` header: **Supabase · N synced**, **Supabase · tables missing**, or **Supabase · N waiting** (with
  **Retry**).
- `GET /api/v1/show/sync` (admin) returns `enabled`, `state`, `pending`, `retrying`, `synced`, `last_error`.
