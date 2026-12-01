-- PNG TOP 20 MUSIC CHART - Complete Supabase PostgreSQL Schema, RLS & RPC Functions
-- Paste and Run this entire file in Supabase Dashboard -> SQL Editor -> New query.

create extension if not exists "pgcrypto";

-- 1. User Profiles (Gmail-authenticated via Google OAuth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique check (email ~* '^[a-z0-9._%+-]+@gmail\.com$'),
  username text not null unique check (char_length(username) between 3 and 24),
  avatar_url text not null default '',
  points integer not null default 0 check (points >= 0),
  invite_code text not null unique,
  invited_by uuid references public.profiles(id) on delete set null,
  invited_count integer not null default 0,
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Submitted Songs (Top 100 pool -> Hit Predictions 21-25 -> Top 20)
create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 100),
  artist text not null check (char_length(artist) between 1 and 80),
  genre text not null check (char_length(genre) between 2 and 40),
  province text not null check (char_length(province) between 2 and 60),
  cover_url text not null default '',
  audio_preview_url text not null default '',
  cover_variant integer not null default 0,
  submitted_by uuid references public.profiles(id) on delete set null,
  week_key text not null,
  votes_count integer not null default 1 check (votes_count >= 0),
  previous_rank integer,
  peak_rank integer not null default 100,
  weeks_on_chart integer not null default 1,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now()
);

-- 3. Weekly Fan Votes
create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  song_id uuid not null references public.songs(id) on delete cascade,
  week_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, song_id, week_key)
);

-- 4. Referral Rewards Ledger
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  invited_id uuid not null unique references public.profiles(id) on delete cascade,
  invited_username text not null default 'fan',
  points_awarded integer not null default 250,
  created_at timestamptz not null default now()
);

alter table public.songs alter column submitted_by drop not null;
alter table public.referrals add column if not exists invited_username text not null default 'fan';
alter table public.profiles add column if not exists is_admin boolean not null default false;
update public.profiles set is_admin = true where lower(email) = 'maljosh16@gmail.com';

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.songs enable row level security;
alter table public.votes enable row level security;
alter table public.referrals enable row level security;

-- Profiles policies
drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update their own username and avatar" on public.profiles;
create policy "Users can update their own username and avatar"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Songs policies (users can view songs they submitted this week for quota tracking)
drop policy if exists "Users can view own submitted songs" on public.songs;
create policy "Users can view own submitted songs"
  on public.songs for select
  using (auth.uid() = submitted_by);

-- Votes policies
drop policy if exists "Users can read their own votes" on public.votes;
create policy "Users can read their own votes"
  on public.votes for select
  using (auth.uid() = user_id);

-- Referrals policies
drop policy if exists "Users can read their own referrals" on public.referrals;
create policy "Users can read their own referrals"
  on public.referrals for select
  using (auth.uid() = inviter_id);

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.songs to authenticated;
grant select on public.votes to authenticated;
grant select on public.referrals to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_email text := lower(coalesce(new.email, ''));
  raw_username text := trim(coalesce(new.raw_user_meta_data->>'username', ''));
  raw_avatar text := coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture', '');
  raw_invite text := trim(coalesce(new.raw_user_meta_data->>'invite_code', ''));
  final_username text;
  gen_invite text;
  inviter uuid;
begin
  if raw_email !~* '^[a-z0-9._%+-]+@gmail\.com$' then
    return new;
  end if;

  if char_length(raw_username) between 3 and 24 then
    final_username := raw_username;
  else
    final_username := left(regexp_replace(split_part(raw_email, '@', 1), '[^a-zA-Z0-9_]', '', 'g'), 14) || '_' || left(new.id::text, 4);
  end if;

  gen_invite := upper(left(regexp_replace(final_username, '[^a-zA-Z0-9]', '', 'g'), 4) || left(replace(new.id::text, '-', ''), 4));

  insert into public.profiles (id, email, username, avatar_url, invite_code, is_admin)
  values (
    new.id,
    raw_email,
    final_username,
    raw_avatar,
    gen_invite,
    (raw_email = 'maljosh16@gmail.com')
  )
  on conflict (id) do nothing;

  if raw_invite <> '' then
    select id into inviter
    from public.profiles
    where upper(invite_code) = upper(raw_invite) and id <> new.id;

    if inviter is not null then
      insert into public.referrals (inviter_id, invited_id, invited_username, points_awarded)
      values (inviter, new.id, final_username, 250)
      on conflict (invited_id) do nothing;

      if found then
        update public.profiles
        set points = points + 250, invited_count = invited_count + 1
        where id = inviter;

        update public.profiles
        set invited_by = inviter
        where id = new.id and invited_by is null;
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
as $$
begin
  if current_setting('role', true) = 'authenticated' then
    new.email := old.email;
    new.points := old.points;
    new.invite_code := old.invite_code;
    new.invited_by := old.invited_by;
    new.invited_count := old.invited_count;
    new.is_admin := old.is_admin;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists protect_profile_fields_before_update on public.profiles;
create trigger protect_profile_fields_before_update
  before update on public.profiles
  for each row execute procedure public.protect_profile_privileged_fields();

-- Helper: ISO Week Key (YYYY-Www)
create or replace function public.current_week_key()
returns text
language sql
stable
as $$
  select to_char(timezone('UTC', now()), 'IYYY-"W"IW');
$$;

-- Public Chart View: ONLY exposes Top 20 (1..20) and Hit Predictions (21..25).
-- Ranks 26..100 stay hidden from public chart listings!
drop function if exists public.get_public_charts();
create or replace function public.get_public_charts()
returns jsonb
language sql
security definer
set search_path = public
as $$
  with ranked as (
    select
      s.id,
      s.title,
      s.artist,
      s.genre,
      s.province,
      s.cover_url,
      s.audio_preview_url,
      s.cover_variant,
      s.votes_count,
      s.previous_rank,
      s.peak_rank,
      s.weeks_on_chart,
      s.created_at,
      row_number() over (order by s.votes_count desc, s.created_at asc) as rank
    from public.songs s
    where s.status = 'active'
    limit 100
  ),
  totals as (
    select
      count(*)::integer as total_active,
      coalesce(sum(votes_count), 0)::integer as total_votes
    from ranked
  )
  select jsonb_build_object(
    'top20', coalesce((select jsonb_agg(r order by r.rank) from ranked r where r.rank <= 20), '[]'::jsonb),
    'hitPredictions', coalesce((select jsonb_agg(r order by r.rank) from ranked r where r.rank between 21 and 25), '[]'::jsonb),
    'totalActiveTracks', (select total_active from totals),
    'totalVotesCast', (select total_votes from totals),
    'weekKey', public.current_week_key()
  );
$$;

-- Search Songs across Top 100 pool WITHOUT leaking hidden ranks (> 25)
drop function if exists public.search_chart_songs(text);
create or replace function public.search_chart_songs(search_query text default '')
returns table (
  id uuid,
  rank integer,
  chart_zone text,
  title text,
  artist text,
  genre text,
  province text,
  cover_url text,
  audio_preview_url text,
  cover_variant integer,
  votes_count integer,
  previous_rank integer,
  peak_rank integer,
  weeks_on_chart integer,
  created_at timestamptz
)
language sql
security definer
as $$
  with ranked as (
    select
      s.*,
      row_number() over (order by s.votes_count desc, s.created_at asc) as pos
    from public.songs s
    where s.status = 'active'
  )
  select
    r.id,
    case when r.pos <= 25 then r.pos::integer else null end as rank,
    case
      when r.pos <= 20 then 'top20'
      when r.pos <= 25 then 'hit_predictions'
      else 'rising'
    end as chart_zone,
    r.title,
    r.artist,
    r.genre,
    r.province,
    r.cover_url,
    r.audio_preview_url,
    r.cover_variant,
    r.votes_count,
    case when r.pos <= 25 then r.previous_rank else null end as previous_rank,
    r.peak_rank,
    r.weeks_on_chart,
    r.created_at
  from ranked r
  where coalesce(search_query, '') = ''
     or r.title ilike '%' || search_query || '%'
     or r.artist ilike '%' || search_query || '%'
     or r.genre ilike '%' || search_query || '%'
     or r.province ilike '%' || search_query || '%'
  order by r.pos asc
  limit 25;
$$;

-- Lookup a single song by ID (for direct vote links) without leaking hidden rank > 25
drop function if exists public.get_chart_song(uuid);
create or replace function public.get_chart_song(target_song_id uuid)
returns table (
  id uuid,
  rank integer,
  chart_zone text,
  title text,
  artist text,
  genre text,
  province text,
  cover_url text,
  audio_preview_url text,
  cover_variant integer,
  votes_count integer,
  previous_rank integer,
  peak_rank integer,
  weeks_on_chart integer,
  created_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  with ranked as (
    select
      s.*,
      row_number() over (order by s.votes_count desc, s.created_at asc) as pos
    from public.songs s
    where s.status = 'active'
  )
  select
    r.id,
    case when r.pos <= 25 then r.pos::integer else null end as rank,
    case
      when r.pos <= 20 then 'top20'
      when r.pos <= 25 then 'hit_predictions'
      else 'rising'
    end as chart_zone,
    r.title,
    r.artist,
    r.genre,
    r.province,
    r.cover_url,
    r.audio_preview_url,
    r.cover_variant,
    r.votes_count,
    case when r.pos <= 25 then r.previous_rank else null end as previous_rank,
    r.peak_rank,
    r.weeks_on_chart,
    r.created_at
  from ranked r
  where r.id = target_song_id;
$$;

-- Atomic Weekly Vote Enforcement (2/week standard, 5/week at 1000+ points)
create or replace function public.cast_chart_vote(target_song_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  uid uuid := auth.uid();
  wk text := public.current_week_key();
  user_points integer;
  vote_limit integer;
  used_votes integer;
begin
  if uid is null then
    raise exception 'Sign in with Gmail to vote.';
  end if;

  select points into user_points from public.profiles where id = uid;
  if user_points is null then
    raise exception 'Complete your profile before voting.';
  end if;

  vote_limit := case when user_points >= 1000 then 5 else 2 end;

  select count(*) into used_votes
  from public.votes
  where user_id = uid and week_key = wk;

  if used_votes >= vote_limit then
    raise exception 'Weekly vote limit reached (% / %).', used_votes, vote_limit;
  end if;

  insert into public.votes (user_id, song_id, week_key)
  values (uid, target_song_id, wk);

  update public.songs
  set votes_count = votes_count + 1
  where id = target_song_id and status = 'active';

  return public.get_public_charts();
end;
$$;

-- Atomic Weekly Song Submission (1/week standard, 3/week at 1000+ points, unlimited for Admin)
drop function if exists public.submit_chart_song(text, text, text, text, text, text);
drop function if exists public.submit_chart_song(text, text, text, text, text, text, integer);
create or replace function public.submit_chart_song(
  p_title text,
  p_artist text,
  p_genre text,
  p_province text,
  p_audio_preview_url text default '',
  p_cover_url text default '',
  p_initial_votes integer default 1
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  wk text := public.current_week_key();
  user_points integer;
  user_is_admin boolean := false;
  user_email text := '';
  sub_limit integer;
  used_subs integer;
  starter_votes integer := 1;
  new_song_id uuid;
begin
  if uid is null then
    raise exception 'Sign in with Gmail to submit a song.';
  end if;

  select points, is_admin, lower(email)
  into user_points, user_is_admin, user_email
  from public.profiles
  where id = uid;

  if user_points is null then
    raise exception 'Complete your profile before submitting a song.';
  end if;

  if coalesce(user_is_admin, false) or user_email = 'maljosh16@gmail.com' then
    update public.songs
    set status = 'archived'
    where status = 'active'
      and submitted_by is null
      and week_key in ('2026-W01', '2025-W52');

    starter_votes := least(100000, greatest(1, coalesce(p_initial_votes, 1)));
  else
    sub_limit := case when user_points >= 1000 then 3 else 1 end;

    select count(*) into used_subs
    from public.songs
    where submitted_by = uid and week_key = wk;

    if used_subs >= sub_limit then
      raise exception 'Weekly submission limit reached (% / %).', used_subs, sub_limit;
    end if;
  end if;

  insert into public.songs (
    title, artist, genre, province, audio_preview_url, cover_url, submitted_by, week_key, votes_count
  )
  values (
    trim(p_title), trim(p_artist), trim(p_genre), trim(p_province),
    coalesce(trim(p_audio_preview_url), ''), coalesce(p_cover_url, ''), uid, wk, starter_votes
  )
  returning id into new_song_id;

  return new_song_id;
end;
$$;

-- Admin: Archive/Remove a song from active charts
create or replace function public.admin_delete_song(target_song_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  user_is_admin boolean := false;
  user_email text := '';
begin
  if uid is null then
    raise exception 'Sign in as Admin first.';
  end if;

  select is_admin, lower(email) into user_is_admin, user_email
  from public.profiles where id = uid;

  if not coalesce(user_is_admin, false) and user_email <> 'maljosh16@gmail.com' then
    raise exception 'Admin access required to remove songs.';
  end if;

  update public.songs
  set status = 'archived'
  where id = target_song_id and status = 'active';

  return public.get_public_charts();
end;
$$;

-- Admin: Clear initial sample demo songs so only real tracks display
create or replace function public.admin_clear_demo_songs()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  user_is_admin boolean := false;
  user_email text := '';
begin
  if uid is null then
    raise exception 'Sign in as Admin first.';
  end if;

  select is_admin, lower(email) into user_is_admin, user_email
  from public.profiles where id = uid;

  if not coalesce(user_is_admin, false) and user_email <> 'maljosh16@gmail.com' then
    raise exception 'Admin access required to clear sample songs.';
  end if;

  update public.songs
  set status = 'archived'
  where status = 'active'
    and submitted_by is null
    and week_key in ('2026-W01', '2025-W52');

  return public.get_public_charts();
end;
$$;

-- Redeem Referral Code (+250 pts to inviter)
create or replace function public.redeem_invite_code(code text)
returns void
language plpgsql
security definer
as $$
declare
  uid uuid := auth.uid();
  inviter uuid;
  invited_name text;
begin
  if uid is null or trim(code) = '' then
    return;
  end if;

  select id into inviter
  from public.profiles
  where upper(invite_code) = upper(trim(code)) and id <> uid;

  if inviter is null then
    return;
  end if;

  select username into invited_name from public.profiles where id = uid;

  insert into public.referrals (inviter_id, invited_id, invited_username, points_awarded)
  values (inviter, uid, coalesce(invited_name, 'fan'), 250)
  on conflict (invited_id) do nothing;

  if found then
    update public.profiles
    set points = points + 250, invited_count = invited_count + 1
    where id = inviter;

    update public.profiles
    set invited_by = inviter
    where id = uid and invited_by is null;
  end if;
end;
$$;

-- 5. Website Ratings (fans can rate the website 1..5 stars + optional review)
create table if not exists public.site_ratings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.site_ratings enable row level security;

drop policy if exists "Users can read their own site rating" on public.site_ratings;
create policy "Users can read their own site rating"
  on public.site_ratings for select
  using (auth.uid() = user_id);

grant select on public.site_ratings to authenticated;

create or replace function public.get_site_ratings()
returns jsonb
language sql
security definer
set search_path = public
as $$
  with stats as (
    select
      coalesce(round(avg(r.rating)::numeric, 1), 0)::float8 as avg_rating,
      count(*)::integer as total_count
    from public.site_ratings r
  ),
  mine as (
    select jsonb_build_object('rating', r.rating, 'comment', r.comment) as val
    from public.site_ratings r
    where r.user_id = auth.uid()
    limit 1
  ),
  recent as (
    select
      r.id,
      p.username,
      r.rating,
      r.comment,
      r.updated_at as created_at
    from public.site_ratings r
    join public.profiles p on p.id = r.user_id
    where coalesce(p.is_admin, false) = false
      and lower(p.email) <> 'maljosh16@gmail.com'
    order by r.updated_at desc
    limit 5
  )
  select jsonb_build_object(
    'averageRating', (select avg_rating from stats),
    'totalRatings', (select total_count from stats),
    'userRating', (select val from mine),
    'recentRatings', coalesce((select jsonb_agg(recent) from recent), '[]'::jsonb)
  );
$$;

create or replace function public.submit_site_rating(p_rating integer, p_comment text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  clean_comment text := left(trim(coalesce(p_comment, '')), 240);
begin
  if uid is null then
    raise exception 'Sign in with Gmail to rate the website.';
  end if;

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Please select a rating between 1 and 5 stars.';
  end if;

  insert into public.site_ratings (user_id, rating, comment)
  values (uid, p_rating, clean_comment)
  on conflict (user_id) do update
  set rating = excluded.rating,
      comment = excluded.comment,
      updated_at = now();

  return public.get_site_ratings();
end;
$$;

grant execute on function public.get_public_charts() to anon, authenticated;
grant execute on function public.search_chart_songs(text) to anon, authenticated;
grant execute on function public.get_chart_song(uuid) to anon, authenticated;
grant execute on function public.cast_chart_vote(uuid) to authenticated;
grant execute on function public.submit_chart_song(text, text, text, text, text, text, integer) to authenticated;
grant execute on function public.admin_delete_song(uuid) to authenticated;
grant execute on function public.admin_clear_demo_songs() to authenticated;
grant execute on function public.redeem_invite_code(text) to authenticated;
grant execute on function public.get_site_ratings() to anon, authenticated;
grant execute on function public.submit_site_rating(integer, text) to authenticated;

-- 6. Media Storage Bucket (MP3/M4A/WAV songs & MP4/WebM/MOV video clips up to 25 MB)
insert into storage.buckets (id, name, public, file_size_limit)
values ('chart-media', 'chart-media', true, 26214400)
on conflict (id) do update
set public = true,
    file_size_limit = 26214400;

drop policy if exists "Public can stream chart media" on storage.objects;
create policy "Public can stream chart media"
  on storage.objects for select
  using (bucket_id = 'chart-media');

drop policy if exists "Signed in users can upload chart media" on storage.objects;
create policy "Signed in users can upload chart media"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chart-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Seed initial 30 tracks only if songs table is empty
do $$
begin
  if not exists (select 1 from public.songs limit 1) then
    insert into public.songs (title, artist, genre, province, cover_variant, week_key, votes_count, previous_rank, peak_rank, weeks_on_chart)
    values
      ('Kundu Heartbeat', 'Jaro & The Garamut Collective', 'PNG Local', 'NCD · Port Moresby', 0, '2026-W01', 1842, 2, 1, 9),
      ('Highlands Rain', 'Meri Kuman', 'Contemporary', 'Western Highlands', 1, '2026-W01', 1715, 1, 1, 12),
      ('Moresby Midnight', 'Boma Kila', 'Hip Hop', 'NCD · Port Moresby', 2, '2026-W01', 1590, 5, 3, 6),
      ('Coral Horizon', 'Talaia Acoustic', 'PNG Local', 'Milne Bay', 3, '2026-W01', 1468, 3, 2, 11),
      ('Rabaul Rising', 'Tolai Brass & Roots', 'Pacific Reggae', 'East New Britain', 4, '2026-W01', 1384, 6, 5, 8),
      ('Lae City Lights', 'Morobe Flow', 'Pacific Afro Fusion', 'Morobe', 5, '2026-W01', 1295, 4, 4, 10),
      ('Sepik Drift', 'Wewak Voices', 'Contemporary', 'East Sepik', 0, '2026-W01', 1210, 9, 7, 5),
      ('Bird of Paradise', 'Nadia Tau', 'PNG International', 'Central Province', 1, '2026-W01', 1154, 7, 6, 7),
      ('Kokoda Dawn', 'Oro Sons', 'PNG Local', 'Northern (Oro)', 2, '2026-W01', 1088, null, 9, 1),
      ('Madang Breeze', 'Kalibobo Sound', 'Pacific Reggae', 'Madang', 3, '2026-W01', 1024, 8, 5, 14),
      ('Goroka Morning', 'Asaro Strings', 'Contemporary', 'Eastern Highlands', 4, '2026-W01', 965, 12, 11, 4),
      ('Kavieng Tide', 'Nusa Island Band', 'Pacific Reggae', 'New Ireland', 5, '2026-W01', 912, 10, 8, 9),
      ('Waigani Hustle', 'Kone & Yung T', 'Hip Hop', 'NCD · Port Moresby', 0, '2026-W01', 864, 15, 13, 3),
      ('Bougainville Gold', 'Buka Roots Crew', 'Pacific Reggae', 'Bougainville', 1, '2026-W01', 819, 11, 10, 6),
      ('Hagen Mist', 'Kuk Heritage', 'PNG Local', 'Western Highlands', 2, '2026-W01', 775, 14, 14, 5),
      ('Manus Blue', 'Lorengau Collective', 'Contemporary', 'Manus', 3, '2026-W01', 730, 17, 16, 4),
      ('Singsing Anthem', 'Simbu Harmony', 'PNG Local', 'Simbu', 4, '2026-W01', 688, 13, 12, 8),
      ('Ela Beach Sunset', 'Vani & Kora', 'Contemporary', 'NCD · Port Moresby', 5, '2026-W01', 642, 19, 18, 2),
      ('Fly River Echo', 'Daru Delta', 'Pacific Reggae', 'Western Province', 0, '2026-W01', 595, 16, 15, 7),
      ('Kimbe Bay', 'Talasea Waves', 'Pacific Reggae', 'West New Britain', 1, '2026-W01', 548, 18, 17, 6),
      ('Alotau Firelight', 'Samarai Keys', 'Pacific Afro Fusion', 'Milne Bay', 2, '2026-W01', 512, 23, 21, 2),
      ('Vanimo Swell', 'Sandaun Surf', 'PNG Local', 'West Sepik', 3, '2026-W01', 486, 24, 22, 2),
      ('Tari Ridge', 'Hela Voices', 'Contemporary', 'Hela', 4, '2026-W01', 459, 21, 21, 3),
      ('Popondetta Groove', 'Iga Boys', 'Hip Hop', 'Northern (Oro)', 5, '2026-W01', 432, null, 24, 1),
      ('Kerema Sunset', 'Gulf Coast Choir', 'PNG Local', 'Gulf', 0, '2026-W01', 408, 25, 25, 2),
      ('Kundiawa Stars', 'Chimbu Electric', 'PNG Local', 'Simbu', 1, '2026-W01', 380, null, 26, 1),
      ('Kokopo Drumline', 'Gazelle Crew', 'Pacific Reggae', 'East New Britain', 2, '2026-W01', 345, null, 27, 1),
      ('Wabag Valley', 'Enga Strings', 'PNG Local', 'Enga', 3, '2026-W01', 310, null, 28, 1),
      ('Mendi Cold Nights', 'SHP Collective', 'Contemporary', 'Southern Highlands', 4, '2026-W01', 275, null, 29, 1),
      ('Konedobu Bounce', 'Lani Beats', 'Hip Hop', 'NCD · Port Moresby', 5, '2026-W01', 240, null, 30, 1);
  end if;
end $$;

notify pgrst, 'reload schema';

