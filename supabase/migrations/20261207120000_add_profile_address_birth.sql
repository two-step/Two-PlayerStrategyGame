-- Profile fields: postal address and birth date. Coordinates are stored alongside
-- the address for future geocoding; clients collect only `addr` for now.
-- Both web and mobile sign-up send these values in auth metadata, which the
-- handle_new_user() trigger copies into public.users.

alter table public.users
  add column if not exists addr varchar(255),
  add column if not exists longitude double precision,
  add column if not exists latitude double precision,
  add column if not exists birth date;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $$
begin
  insert into public.users (
    id, name, nickname, use_nickname, subscribed_to_news, agreed_to_terms_at,
    addr, longitude, latitude, birth
  )
  values (
    new.id,
    new.raw_user_meta_data ->> 'name',
    nullif(new.raw_user_meta_data ->> 'nickname', ''),
    coalesce((new.raw_user_meta_data ->> 'use_nickname')::boolean, false),
    coalesce((new.raw_user_meta_data ->> 'subscribed_to_news')::boolean, false),
    (new.raw_user_meta_data ->> 'agreed_to_terms_at')::timestamptz,
    nullif(new.raw_user_meta_data ->> 'addr', ''),
    nullif(new.raw_user_meta_data ->> 'longitude', '')::double precision,
    nullif(new.raw_user_meta_data ->> 'latitude', '')::double precision,
    nullif(new.raw_user_meta_data ->> 'birth', '')::date
  );
  return new;
end;
$$;
