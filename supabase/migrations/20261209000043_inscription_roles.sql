-- Inscription par profil : client (court), vendeur et livreur (détaillés).
-- Le serveur (fonction signup-phone) crée le compte puis remplit tout d'un coup avec complete_signup.
alter table public.professional_profiles add column if not exists business_address text check (business_address is null or char_length(business_address) <= 200);
alter table public.professional_profiles add column if not exists sector text check (sector is null or char_length(sector) <= 80);
alter table public.professional_profiles add column if not exists product_types text check (product_types is null or char_length(product_types) <= 200);
alter table public.couriers add column if not exists plate text check (plate is null or char_length(plate) <= 20);
alter table public.couriers add column if not exists address text check (address is null or char_length(address) <= 200);
alter table public.couriers add column if not exists email text check (email is null or char_length(email) <= 120);
grant select (plate, address) on public.couriers to authenticated;

create or replace function public.complete_signup(p_user uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_role text := coalesce(p ->> 'role', 'client');
  v_name text := left(btrim(coalesce(p ->> 'full_name', '')), 120);
  v_cc text := upper(coalesce(p ->> 'country', 'GN'));
  v_city text := left(btrim(coalesce(p ->> 'city', '')), 80);
  v_addr text := nullif(left(btrim(coalesce(p ->> 'address', '')), 200), '');
  v_email text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_phone text;
begin
  if v_role not in ('client', 'seller', 'courier') then raise exception 'bad_role' using errcode = '22023'; end if;
  if char_length(v_name) < 2 then raise exception 'bad_name' using errcode = '22023'; end if;
  if not exists (select 1 from public.countries where code = v_cc) then v_cc := 'GN'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' then raise exception 'invalid_email' using errcode = '22023'; end if;
  select phone into v_phone from public.profiles where id = p_user;

  update public.profiles
     set full_name = v_name, country_code = v_cc, city = nullif(v_city, ''),
         district = coalesce(left(v_addr, 80), nullif(v_city, '')), referral_source = coalesce(referral_source, case when p ->> 'source' in ('facebook', 'tiktok', 'instagram', 'whatsapp', 'youtube', 'snapchat', 'linkedin', 'x', 'friend', 'other') then p ->> 'source' else 'other' end)
   where id = p_user;
  insert into public.user_consents (user_id, consent_type, policy_version, granted)
  values (p_user, 'terms', coalesce(p ->> 'terms_version', '2026-11'), true), (p_user, 'privacy', coalesce(p ->> 'terms_version', '2026-11'), true);

  if v_role = 'seller' then
    insert into public.user_roles (user_id, role) values (p_user, 'professional') on conflict do nothing;
    insert into public.professional_profiles (user_id, display_name, headline, business_address, sector, product_types, skills)
    values (p_user, left(coalesce(nullif(btrim(p ->> 'business_name'), ''), v_name), 80), left(coalesce(p ->> 'sector', ''), 80), v_addr,
            nullif(left(btrim(coalesce(p ->> 'sector', '')), 80), ''), nullif(left(btrim(coalesce(p ->> 'product_types', '')), 200), ''),
            case when nullif(btrim(coalesce(p ->> 'product_types', '')), '') is null then '{}'::text[] else array[left(btrim(p ->> 'product_types'), 60)] end)
    on conflict (user_id) do update set display_name = excluded.display_name, headline = excluded.headline, business_address = excluded.business_address,
      sector = excluded.sector, product_types = excluded.product_types;
    insert into public.professional_contacts (user_id, phone, whatsapp, email)
    values (p_user, v_phone, v_phone, v_email)
    on conflict (user_id) do update set phone = excluded.phone, whatsapp = excluded.whatsapp, email = excluded.email;
    update public.user_preferences set active_mode = 'professional' where user_id = p_user;
  else
    insert into public.user_roles (user_id, role) values (p_user, 'client') on conflict do nothing;
    insert into public.client_profiles (user_id) values (p_user) on conflict do nothing;
    update public.user_preferences set active_mode = 'client' where user_id = p_user;
  end if;

  if v_role = 'courier' then
    insert into public.couriers (user_id, full_name, phone, city, vehicle, plate, address, email, country_code)
    values (p_user, v_name, coalesce(v_phone, '+000000000'), coalesce(nullif(v_city, ''), 'Ville'),
            case when p ->> 'vehicle' in ('moto', 'voiture', 'velo', 'tricycle') then p ->> 'vehicle' else 'moto' end,
            nullif(upper(left(btrim(coalesce(p ->> 'plate', '')), 20)), ''), v_addr, v_email, v_cc)
    on conflict (user_id) do nothing;
  end if;
end $$;
revoke all on function public.complete_signup(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.complete_signup(uuid, jsonb) to service_role;
