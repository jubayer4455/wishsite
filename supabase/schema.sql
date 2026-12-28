-- ============================================================================
-- Zuu Wish + ASCII Studio — Unified Supabase Schema & Per-User Privacy Model
-- Safe to re-run (idempotent). Run in Supabase Dashboard -> SQL Editor
-- Project: https://zlotgghqdfrbxeuinjjy.supabase.co
-- Also enable: Authentication -> Providers -> Anonymous Sign-Ins (for video uploads)
-- ============================================================================

-- Helper: SHA-256 hex digest using Postgres core (no extension required)
create or replace function public.zuu_sha256_hex(p_text text)
returns text
language sql
immutable
strict
set search_path = public
as $$
  select encode(sha256(convert_to(p_text, 'utf8')), 'hex');
$$;

-- ============================================================================
-- PART A: ZUU WISHES TABLE (Proposal, Quiz, NGL, Birthday, Sorry)
-- ============================================================================

create table if not exists public.wishes (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{3,64}$'),
  owner_key_hash text not null check (length(owner_key_hash) = 64),
  mode text not null default 'proposal' check (mode in ('proposal', 'quiz', 'ngl', 'birthday', 'sorry')),
  to_name text not null default '',
  from_name text not null default '',
  whatsapp text not null default '',
  question text not null default '',
  love_note text not null default '',
  theme text not null default 'pink',
  match_score integer not null default 98,
  status text not null default 'created' check (status in ('created', 'opened', 'accepted', 'confirmed')),
  open_count integer not null default 0,
  no_dodges integer not null default 0,
  riddle_attempts integer not null default 0,
  math_question text not null default '',
  math_answer text not null default '',
  date_day text not null default '',
  date_time text not null default '',
  time_slot text not null default '',
  when_formatted text not null default '',
  location text not null default '',
  foods jsonb not null default '[]'::jsonb,
  gifts jsonb not null default '[]'::jsonb,
  dress_code text not null default '',
  reply_note text not null default '',
  summary_text text not null default '',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  last_opened_at timestamptz,
  accepted_at timestamptz,
  confirmed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_wishes_owner_hash_updated
  on public.wishes (owner_key_hash, updated_at desc);

alter table public.wishes enable row level security;
revoke all on table public.wishes from public;
revoke all on table public.wishes from anon;
revoke all on table public.wishes from authenticated;

-- 1. Create or update a wish strictly by its owner's secret key
create or replace function public.upsert_wish_by_owner(
  p_id text,
  p_owner_key text,
  p_mode text default 'proposal',
  p_to_name text default '',
  p_from_name text default '',
  p_whatsapp text default '',
  p_question text default '',
  p_love_note text default '',
  p_theme text default 'pink',
  p_match_score integer default 98,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_row public.wishes%rowtype;
begin
  if p_id is null or p_id !~ '^[a-zA-Z0-9_-]{3,64}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_id');
  end if;
  if p_owner_key is null or length(trim(p_owner_key)) < 16 then
    return jsonb_build_object('ok', false, 'error', 'invalid_owner_key');
  end if;

  v_hash := public.zuu_sha256_hex(trim(p_owner_key));

  select * into v_row from public.wishes where id = p_id;
  if found and v_row.owner_key_hash <> v_hash then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  insert into public.wishes (
    id, owner_key_hash, mode, to_name, from_name, whatsapp, question, love_note,
    theme, match_score, payload
  )
  values (
    p_id,
    v_hash,
    case when p_mode in ('proposal','quiz','ngl','birthday','sorry') then p_mode else 'proposal' end,
    left(coalesce(p_to_name, ''), 40),
    left(coalesce(p_from_name, ''), 40),
    left(regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g'), 20),
    left(coalesce(p_question, ''), 140),
    left(coalesce(p_love_note, ''), 500),
    left(coalesce(p_theme, 'pink'), 20),
    coalesce(p_match_score, 98),
    coalesce(p_payload, '{}'::jsonb)
  )
  on conflict (id) do update set
    mode = excluded.mode,
    to_name = excluded.to_name,
    from_name = excluded.from_name,
    whatsapp = excluded.whatsapp,
    question = excluded.question,
    love_note = excluded.love_note,
    theme = excluded.theme,
    match_score = excluded.match_score,
    payload = excluded.payload,
    updated_at = now()
  where public.wishes.owner_key_hash = v_hash
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'wish', to_jsonb(v_row) - 'owner_key_hash'
  );
end;
$$;

-- 2. List ONLY wishes owned by this browser's secret key
create or replace function public.list_my_wishes(p_owner_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_items jsonb;
begin
  if p_owner_key is null or length(trim(p_owner_key)) < 16 then
    return jsonb_build_object('ok', true, 'wishes', '[]'::jsonb);
  end if;
  v_hash := public.zuu_sha256_hex(trim(p_owner_key));

  select coalesce(jsonb_agg(to_jsonb(w) - 'owner_key_hash' order by w.updated_at desc), '[]'::jsonb)
    into v_items
    from (
      select * from public.wishes
       where owner_key_hash = v_hash
       order by updated_at desc
       limit 100
    ) w;

  return jsonb_build_object('ok', true, 'wishes', v_items);
end;
$$;

-- 3. Delete ONLY a wish owned by this browser's secret key
create or replace function public.delete_my_wish(p_id text, p_owner_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_deleted integer;
begin
  if p_id is null or p_owner_key is null or length(trim(p_owner_key)) < 16 then
    return jsonb_build_object('ok', false);
  end if;
  v_hash := public.zuu_sha256_hex(trim(p_owner_key));
  delete from public.wishes where id = p_id and owner_key_hash = v_hash;
  get diagnostics v_deleted = row_count;
  return jsonb_build_object('ok', v_deleted > 0);
end;
$$;

-- 4. Fetch a single unlisted wish by exact ID (never exposes owner_key_hash)
create or replace function public.get_wish_by_link(p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.wishes%rowtype;
begin
  if p_id is null or p_id !~ '^[a-zA-Z0-9_-]{3,64}$' then
    return jsonb_build_object('ok', false, 'status', 'not_found');
  end if;
  select * into v_row from public.wishes where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'wish', to_jsonb(v_row) - 'owner_key_hash');
end;
$$;

-- 5. Recipient submits open/action/response safely (cannot overwrite creator fields)
create or replace function public.submit_wish_response(
  p_id text,
  p_status text default null,
  p_increment_open boolean default false,
  p_no_dodges integer default null,
  p_riddle_attempts integer default null,
  p_math_question text default null,
  p_math_answer text default null,
  p_date_day text default null,
  p_date_time text default null,
  p_time_slot text default null,
  p_when_formatted text default null,
  p_location text default null,
  p_foods jsonb default null,
  p_gifts jsonb default null,
  p_dress_code text default null,
  p_reply_note text default null,
  p_summary_text text default null,
  p_append_entry jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.wishes%rowtype;
  v_cur_rank integer;
  v_new_rank integer;
  v_next_status text;
  v_entries jsonb;
  v_next_payload jsonb;
begin
  if p_id is null or p_id !~ '^[a-zA-Z0-9_-]{3,64}$' then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  select * into v_row from public.wishes where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  v_cur_rank := case v_row.status when 'created' then 1 when 'opened' then 2 when 'accepted' then 3 when 'confirmed' then 4 else 1 end;
  v_new_rank := case p_status when 'created' then 1 when 'opened' then 2 when 'accepted' then 3 when 'confirmed' then 4 else 0 end;
  v_next_status := case when v_new_rank >= v_cur_rank and p_status in ('created','opened','accepted','confirmed') then p_status else v_row.status end;

  v_next_payload := coalesce(v_row.payload, '{}'::jsonb);
  if p_append_entry is not null and jsonb_typeof(p_append_entry) = 'object' then
    v_entries := coalesce(v_next_payload -> 'entries', '[]'::jsonb);
    v_entries := jsonb_build_array(p_append_entry || jsonb_build_object('at', now())) || v_entries;
    -- Keep latest 200 entries
    select coalesce(jsonb_agg(elem), '[]'::jsonb)
      into v_entries
      from (
        select elem from jsonb_array_elements(v_entries) with ordinality t(elem, ord)
        where ord <= 200
        order by ord
      ) sub;
    v_next_payload := jsonb_set(v_next_payload, '{entries}', v_entries, true);
  end if;

  update public.wishes set
    status = v_next_status,
    open_count = case when coalesce(p_increment_open, false) then v_row.open_count + 1 else v_row.open_count end,
    no_dodges = greatest(v_row.no_dodges, coalesce(p_no_dodges, 0)),
    riddle_attempts = greatest(v_row.riddle_attempts, coalesce(p_riddle_attempts, 0)),
    math_question = coalesce(left(p_math_question, 40), v_row.math_question),
    math_answer = coalesce(left(p_math_answer, 40), v_row.math_answer),
    date_day = coalesce(left(p_date_day, 20), v_row.date_day),
    date_time = coalesce(left(p_date_time, 20), v_row.date_time),
    time_slot = coalesce(left(p_time_slot, 60), v_row.time_slot),
    when_formatted = coalesce(left(p_when_formatted, 120), v_row.when_formatted),
    location = coalesce(left(p_location, 100), v_row.location),
    foods = case when p_foods is not null and jsonb_typeof(p_foods) = 'array' then p_foods else v_row.foods end,
    gifts = case when p_gifts is not null and jsonb_typeof(p_gifts) = 'array' then p_gifts else v_row.gifts end,
    dress_code = coalesce(left(p_dress_code, 100), v_row.dress_code),
    reply_note = coalesce(left(p_reply_note, 300), v_row.reply_note),
    summary_text = coalesce(left(p_summary_text, 1000), v_row.summary_text),
    payload = v_next_payload,
    opened_at = coalesce(v_row.opened_at, case when coalesce(p_increment_open, false) or p_status = 'opened' then now() else null end),
    last_opened_at = case when coalesce(p_increment_open, false) then now() else v_row.last_opened_at end,
    accepted_at = coalesce(v_row.accepted_at, case when p_status = 'accepted' then now() else null end),
    confirmed_at = case when p_status = 'confirmed' then coalesce(v_row.confirmed_at, now()) else v_row.confirmed_at end,
    updated_at = now()
  where id = p_id
  returning * into v_row;

  return jsonb_build_object('ok', true, 'wish', to_jsonb(v_row) - 'owner_key_hash');
end;
$$;

revoke all on function public.upsert_wish_by_owner(text,text,text,text,text,text,text,text,text,integer,jsonb) from public;
grant execute on function public.upsert_wish_by_owner(text,text,text,text,text,text,text,text,text,integer,jsonb) to anon, authenticated;

revoke all on function public.list_my_wishes(text) from public;
grant execute on function public.list_my_wishes(text) to anon, authenticated;

revoke all on function public.delete_my_wish(text,text) from public;
grant execute on function public.delete_my_wish(text,text) to anon, authenticated;

revoke all on function public.get_wish_by_link(text) from public;
grant execute on function public.get_wish_by_link(text) to anon, authenticated;

revoke all on function public.submit_wish_response(text,text,boolean,integer,integer,text,text,text,text,text,text,text,jsonb,jsonb,text,text,text,jsonb) from public;
grant execute on function public.submit_wish_response(text,text,boolean,integer,integer,text,text,text,text,text,text,text,jsonb,jsonb,text,text,text,jsonb) to anon, authenticated;


-- ============================================================================
-- PART B: ASCII STUDIO PORTRAITS (Zero-Login Per-Browser Isolation + Unlisted Links)
-- ============================================================================

create table if not exists public.portraits (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{3,64}$'),
  owner_id uuid references auth.users(id) on delete cascade default auth.uid(),
  owner_key_hash text,
  title text not null default 'Untitled Portrait',
  message text not null default '',
  image_data text not null,
  settings jsonb not null default '{}'::jsonb,
  views bigint not null default 0,
  max_views integer check (max_views is null or max_views >= 1),
  expires_at timestamptz,
  passcode_hash text,
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.portraits add column if not exists owner_key_hash text;
create index if not exists idx_portraits_owner_created on public.portraits (owner_id, created_at desc);
create index if not exists idx_portraits_owner_key_hash on public.portraits (owner_key_hash, created_at desc);

alter table public.portraits enable row level security;

drop policy if exists "portraits_owner_select" on public.portraits;
drop policy if exists "portraits_owner_insert" on public.portraits;
drop policy if exists "portraits_owner_update" on public.portraits;
drop policy if exists "portraits_owner_delete" on public.portraits;

create policy "portraits_owner_select" on public.portraits for select to authenticated using (auth.uid() = owner_id);
create policy "portraits_owner_insert" on public.portraits for insert to authenticated with check (auth.uid() = owner_id);
create policy "portraits_owner_update" on public.portraits for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "portraits_owner_delete" on public.portraits for delete to authenticated using (auth.uid() = owner_id);

revoke all on table public.portraits from public;
revoke all on table public.portraits from anon;
grant select, insert, update, delete on table public.portraits to authenticated;

-- Zero-Login Owner RPCs (works with or without Supabase Auth signInAnonymously)
create or replace function public.upsert_my_portrait(
  p_id text,
  p_owner_key text,
  p_title text default 'Untitled Portrait',
  p_message text default '',
  p_image_data text default '',
  p_settings jsonb default '{}'::jsonb,
  p_max_views integer default null,
  p_expires_at timestamptz default null,
  p_passcode_hash text default null,
  p_keep_passcode boolean default false,
  p_is_public boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_row public.portraits%rowtype;
begin
  if p_id is null or p_id !~ '^[a-zA-Z0-9_-]{3,64}$' then
    return jsonb_build_object('ok', false, 'error', 'Invalid portrait slug/id');
  end if;
  if p_owner_key is null or length(trim(p_owner_key)) < 16 then
    return jsonb_build_object('ok', false, 'error', 'Missing browser owner key');
  end if;

  v_hash := public.zuu_sha256_hex(trim(p_owner_key));
  select * into v_row from public.portraits where id = p_id;
  if found then
    if (v_row.owner_key_hash is distinct from v_hash)
       and (auth.uid() is null or v_row.owner_id is distinct from auth.uid()) then
      return jsonb_build_object('ok', false, 'error', 'This slug is already claimed by another user.');
    end if;
  end if;

  insert into public.portraits (
    id, owner_id, owner_key_hash, title, message, image_data, settings,
    max_views, expires_at, passcode_hash, is_public
  )
  values (
    p_id,
    auth.uid(),
    v_hash,
    coalesce(nullif(trim(p_title), ''), 'Untitled Portrait'),
    coalesce(p_message, ''),
    coalesce(p_image_data, ''),
    coalesce(p_settings, '{}'::jsonb),
    p_max_views,
    p_expires_at,
    p_passcode_hash,
    coalesce(p_is_public, true)
  )
  on conflict (id) do update set
    owner_id = coalesce(public.portraits.owner_id, auth.uid()),
    owner_key_hash = coalesce(public.portraits.owner_key_hash, v_hash),
    title = excluded.title,
    message = excluded.message,
    image_data = excluded.image_data,
    settings = excluded.settings,
    max_views = excluded.max_views,
    expires_at = excluded.expires_at,
    passcode_hash = case when p_keep_passcode then public.portraits.passcode_hash else excluded.passcode_hash end,
    is_public = excluded.is_public,
    updated_at = now()
  where public.portraits.owner_key_hash = v_hash
     or (auth.uid() is not null and public.portraits.owner_id = auth.uid())
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'portrait', (to_jsonb(v_row) - 'owner_key_hash' - 'owner_id' - 'passcode_hash')
      || jsonb_build_object('has_passcode', (v_row.passcode_hash is not null and length(v_row.passcode_hash) > 0))
  );
end;
$$;

create or replace function public.list_my_portraits(p_owner_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_items jsonb;
begin
  if (p_owner_key is null or length(trim(p_owner_key)) < 16) and auth.uid() is null then
    return jsonb_build_object('ok', true, 'portraits', '[]'::jsonb);
  end if;
  v_hash := case when p_owner_key is not null and length(trim(p_owner_key)) >= 16
              then public.zuu_sha256_hex(trim(p_owner_key)) else '__none__' end;

  select coalesce(jsonb_agg(
    ((to_jsonb(p) - 'owner_key_hash' - 'owner_id' - 'passcode_hash')
      || jsonb_build_object('has_passcode', (p.passcode_hash is not null and length(p.passcode_hash) > 0)))
    order by p.created_at desc
  ), '[]'::jsonb)
    into v_items
    from (
      select * from public.portraits
       where owner_key_hash = v_hash
          or (auth.uid() is not null and owner_id = auth.uid())
       order by created_at desc
       limit 100
    ) p;

  return jsonb_build_object('ok', true, 'portraits', v_items);
end;
$$;

create or replace function public.toggle_my_portrait(p_id text, p_owner_key text, p_is_public boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_count integer;
begin
  v_hash := case when p_owner_key is not null and length(trim(p_owner_key)) >= 16
              then public.zuu_sha256_hex(trim(p_owner_key)) else '__none__' end;
  update public.portraits
     set is_public = coalesce(p_is_public, true), updated_at = now()
   where id = p_id
     and (owner_key_hash = v_hash or (auth.uid() is not null and owner_id = auth.uid()));
  get diagnostics v_count = row_count;
  return jsonb_build_object('ok', v_count > 0);
end;
$$;

create or replace function public.delete_my_portrait(p_id text, p_owner_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_count integer;
begin
  v_hash := case when p_owner_key is not null and length(trim(p_owner_key)) >= 16
              then public.zuu_sha256_hex(trim(p_owner_key)) else '__none__' end;
  delete from public.portraits
   where id = p_id
     and (owner_key_hash = v_hash or (auth.uid() is not null and owner_id = auth.uid()));
  get diagnostics v_count = row_count;
  return jsonb_build_object('ok', v_count > 0);
end;
$$;

-- Existing Unlisted Viewer RPC (unchanged signature, preserves existing portraits)
create or replace function public.get_portrait_by_link(
  p_id text,
  p_passcode_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.portraits%rowtype;
  v_updated public.portraits%rowtype;
begin
  if p_id is null or p_id !~ '^[a-zA-Z0-9_-]{3,64}$' then
    return jsonb_build_object('status', 'not_found');
  end if;

  select * into v_row from public.portraits where id = p_id;
  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  if auth.uid() is not null and v_row.owner_id is not null and auth.uid() = v_row.owner_id then
    return jsonb_build_object(
      'status', 'ok',
      'is_owner', true,
      'portrait', jsonb_build_object(
        'id', v_row.id, 'title', v_row.title, 'message', v_row.message,
        'image_data', v_row.image_data, 'settings', v_row.settings,
        'views', v_row.views, 'max_views', v_row.max_views,
        'expires_at', v_row.expires_at, 'is_public', v_row.is_public,
        'created_at', v_row.created_at
      )
    );
  end if;

  if not v_row.is_public then
    return jsonb_build_object('status', 'revoked');
  end if;
  if v_row.expires_at is not null and v_row.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  if v_row.max_views is not null and v_row.views >= v_row.max_views then
    return jsonb_build_object('status', 'limit_reached');
  end if;
  if v_row.passcode_hash is not null and length(v_row.passcode_hash) > 0 then
    if p_passcode_hash is null or length(trim(p_passcode_hash)) = 0 then
      return jsonb_build_object('status', 'passcode_required');
    end if;
    if lower(trim(p_passcode_hash)) <> lower(v_row.passcode_hash) then
      return jsonb_build_object('status', 'wrong_passcode');
    end if;
  end if;

  update public.portraits
     set views = views + 1
   where id = p_id
     and is_public = true
     and (expires_at is null or expires_at > now())
     and (max_views is null or views < max_views)
  returning * into v_updated;

  if not found then
    return jsonb_build_object('status', 'limit_reached');
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'is_owner', false,
    'portrait', jsonb_build_object(
      'id', v_updated.id, 'title', v_updated.title, 'message', v_updated.message,
      'image_data', v_updated.image_data, 'settings', v_updated.settings,
      'views', v_updated.views, 'max_views', v_updated.max_views,
      'expires_at', v_updated.expires_at, 'is_public', v_updated.is_public,
      'created_at', v_updated.created_at
    )
  );
end;
$$;

revoke all on function public.upsert_my_portrait(text,text,text,text,text,jsonb,integer,timestamptz,text,boolean,boolean) from public;
grant execute on function public.upsert_my_portrait(text,text,text,text,text,jsonb,integer,timestamptz,text,boolean,boolean) to anon, authenticated;

revoke all on function public.list_my_portraits(text) from public;
grant execute on function public.list_my_portraits(text) to anon, authenticated;

revoke all on function public.toggle_my_portrait(text,text,boolean) from public;
grant execute on function public.toggle_my_portrait(text,text,boolean) to anon, authenticated;

revoke all on function public.delete_my_portrait(text,text) from public;
grant execute on function public.delete_my_portrait(text,text) to anon, authenticated;

revoke all on function public.get_portrait_by_link(text, text) from public;
grant execute on function public.get_portrait_by_link(text, text) to anon, authenticated;

-- Video storage bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portrait-videos', 'portrait-videos', true, 52428800, array['video/mp4','video/webm','video/quicktime','video/x-m4v'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "portrait_videos_owner_select" on storage.objects;
drop policy if exists "portrait_videos_owner_insert" on storage.objects;
drop policy if exists "portrait_videos_owner_update" on storage.objects;
drop policy if exists "portrait_videos_owner_delete" on storage.objects;

create policy "portrait_videos_owner_select" on storage.objects for select to authenticated
  using (bucket_id = 'portrait-videos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "portrait_videos_owner_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'portrait-videos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "portrait_videos_owner_update" on storage.objects for update to authenticated
  using (bucket_id = 'portrait-videos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'portrait-videos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "portrait_videos_owner_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'portrait-videos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "portrait_videos_anon_insert" on storage.objects;
create policy "portrait_videos_anon_insert" on storage.objects for insert to anon
  with check (
    bucket_id = 'portrait-videos'
    and (storage.foldername(name))[1] = 'zuu'
    and (storage.foldername(name))[2] ~ '^[a-f0-9]{64}$'
  );
