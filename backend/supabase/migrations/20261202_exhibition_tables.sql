-- NEBULA ECI exhibition: cloud copy of visitor sessions, transitions, station history and contact forms.
--
-- Run once in the Supabase SQL editor (Dashboard -> SQL -> New query -> paste -> Run). Safe to run again: every
-- statement is "if not exists" / "or replace". It only ADDS new tables prefixed exhibition_; no existing table
-- (companies, events, ...) is altered or read.
--
-- The backend writes with its service-role key (backend/.env, never in the browser), which bypasses row level
-- security. RLS is enabled with NO policies for anon / authenticated, so nothing here - in particular visitor contact
-- details - is readable or writable with the public (anon) key.
--
-- Row ids are stable UUIDs computed by the backend (uuid5), so a retried upsert never creates a duplicate.

create extension if not exists pgcrypto;

-- 1. one row per visitor (latest state) ----------------------------------------------------------------------------
create table if not exists public.exhibition_sessions (
    id              uuid primary key,                       -- the visitor's session UUID (= visitor id)
    visitor_id      uuid not null,
    company_id      uuid,                                   -- companies.id when the company is listed; null otherwise
    company_name    text not null,
    employee_id     text,                                   -- NKL1 ... (configuration, not a table)
    current_phase   smallint check (current_phase between 0 and 6),
    current_station smallint check (current_station between 1 and 5),
    session_status  text not null check (session_status in ('QUEUED','INTRO_PLAYING','WAITING','PRESENTING','PAUSED',
                                                             'FEEDBACK','COMPLETED','CANCELLED','INTERRUPTED')),
    sector_id       text,
    subsector       text,
    metadata        jsonb not null default '{}'::jsonb,
    started_at      timestamptz,
    completed_at    timestamptz,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);
-- company_id deliberately has no foreign key: a visitor can be an unlisted company, and the exhibition copy must never
-- fail because a company row changed. Join on it for reporting.
create index if not exists exhibition_sessions_company_idx on public.exhibition_sessions (company_id);
create index if not exists exhibition_sessions_status_idx on public.exhibition_sessions (session_status);
create index if not exists exhibition_sessions_created_idx on public.exhibition_sessions (created_at desc);

-- 2. every event and phase transition ------------------------------------------------------------------------------
create table if not exists public.exhibition_session_events (
    id              uuid primary key,
    session_id      uuid not null references public.exhibition_sessions (id) on delete cascade,
    visitor_id      uuid not null,
    event_type      text not null,
    previous_phase  smallint check (previous_phase between 0 and 6),
    new_phase       smallint check (new_phase between 0 and 6),
    station_id      smallint check (station_id between 1 and 5),
    employee_id     text,
    trigger_source  text check (trigger_source in ('automatic','employee','admin')),
    event_data      jsonb not null default '{}'::jsonb,
    created_at      timestamptz not null default now()
);
create index if not exists exhibition_events_session_idx on public.exhibition_session_events (session_id, created_at);
create index if not exists exhibition_events_type_idx on public.exhibition_session_events (event_type);

-- 3. one row per stay of a visitor on a station ----------------------------------------------------------------------
create table if not exists public.exhibition_station_history (
    id              uuid primary key,
    session_id      uuid not null references public.exhibition_sessions (id) on delete cascade,
    visitor_id      uuid not null,
    station_id      smallint not null check (station_id between 1 and 5),
    phase           smallint not null check (phase between 2 and 6),
    allocated_at    timestamptz,
    started_at      timestamptz,
    completed_at    timestamptz,
    released_at     timestamptz,
    status          text not null check (status in ('playing','completed','released','released_early','interrupted','cancelled'))
);
create index if not exists exhibition_station_history_session_idx on public.exhibition_station_history (session_id);
create index if not exists exhibition_station_history_station_idx on public.exhibition_station_history (station_id, allocated_at);

-- 4. the contact form after Phase 6 (one per visitor) ----------------------------------------------------------------
create table if not exists public.exhibition_contacts (
    id                      uuid primary key,
    session_id              uuid not null unique references public.exhibition_sessions (id) on delete restrict,
    visitor_id              uuid not null,
    company_id              uuid,
    full_name               text not null check (length(btrim(full_name)) >= 2),
    company_name            text not null,
    designation             text not null,
    work_email              text not null check (work_email ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'),
    mobile_number           text not null check (mobile_number ~ '^\+?[0-9]{7,15}$'),
    area_of_interest        text not null check (area_of_interest in ('Data Analytics','Artificial Intelligence','Automation',
                                                                     'Software Development','Digital Transformation',
                                                                     'Cloud and Infrastructure','Other')),
    additional_requirements text,
    consent_given           boolean not null check (consent_given),
    submitted_at            timestamptz not null,
    created_at              timestamptz not null default now()
);
create index if not exists exhibition_contacts_submitted_idx on public.exhibition_contacts (submitted_at desc);

-- 5. per visitor: how much of it is in Supabase -----------------------------------------------------------------------
create table if not exists public.exhibition_sync_status (
    id              uuid primary key,
    session_id      uuid not null unique references public.exhibition_sessions (id) on delete cascade,
    sync_status     text not null check (sync_status in ('pending','synced','failed')),
    last_synced_at  timestamptz,
    retry_count     integer not null default 0 check (retry_count >= 0),
    last_error      text,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);

-- keep updated_at current on direct edits (the backend also sends it)
create or replace function public.exhibition_touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists exhibition_sessions_touch on public.exhibition_sessions;
create trigger exhibition_sessions_touch before update on public.exhibition_sessions
    for each row execute function public.exhibition_touch_updated_at();
drop trigger if exists exhibition_sync_status_touch on public.exhibition_sync_status;
create trigger exhibition_sync_status_touch before update on public.exhibition_sync_status
    for each row execute function public.exhibition_touch_updated_at();

-- row level security: on, with no policies for anon / authenticated (service role only) --------------------------------
alter table public.exhibition_sessions        enable row level security;
alter table public.exhibition_session_events  enable row level security;
alter table public.exhibition_station_history enable row level security;
alter table public.exhibition_contacts        enable row level security;
alter table public.exhibition_sync_status     enable row level security;
revoke all on public.exhibition_sessions, public.exhibition_session_events, public.exhibition_station_history,
              public.exhibition_contacts, public.exhibition_sync_status from anon, authenticated;
