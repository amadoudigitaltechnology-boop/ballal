-- Bitiki : notifications promos et nouveautés + parrainage (lien / code d'invitation).

-- ═════════════ 1. Parrainage ═════════════
-- Colonnes non modifiables par l'utilisateur (aucun droit UPDATE accordé dessus).
alter table public.profiles add column if not exists referral_code text;
alter table public.profiles add column if not exists referred_by uuid references public.profiles (id) on delete set null;
alter table public.profiles add column if not exists boost_credit_days integer not null default 0;
alter table public.profiles drop constraint if exists profiles_boost_credit_days_check;
alter table public.profiles add constraint profiles_boost_credit_days_check check (boost_credit_days between 0 and 365);
alter table public.profiles drop constraint if exists profiles_referral_code_check;
alter table public.profiles add constraint profiles_referral_code_check check (referral_code is null or referral_code ~ '^BTK[A-Z0-9]{5}$');
create unique index if not exists profiles_referral_code_key on public.profiles (referral_code);
create index if not exists profiles_referred_by_idx on public.profiles (referred_by);

-- Récompense : jours de boost offerts au parrain par filleul, plafond mensuel ; lien de téléchargement partagé.
insert into public.app_settings (key, value, is_public) values
  ('referral', '{"reward_days": 2, "monthly_cap_days": 30}'::jsonb, true),
  ('app_download_url', '"https://play.google.com/store/apps/details?id=com.amadoutechnology.ballal"'::jsonb, true)
on conflict (key) do nothing;

-- Mon code (créé à la première demande), mes filleuls, mes jours offerts.
create or replace function public.my_referral()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_try int := 0;
begin
  if v_uid is null or not public.is_active_user() then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select referral_code into v_code from public.profiles where id = v_uid;
  while v_code is null and v_try < 8 loop
    v_try := v_try + 1;
    begin
      v_code := 'BTK' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
      update public.profiles set referral_code = v_code where id = v_uid and referral_code is null;
    exception when unique_violation then
      v_code := null;
    end;
  end loop;
  return jsonb_build_object(
    'code', v_code,
    'invited', (select count(*) from public.profiles where referred_by = v_uid),
    'credit_days', (select boost_credit_days from public.profiles where id = v_uid),
    'reward_days', coalesce((select (value ->> 'reward_days')::int from public.app_settings where key = 'referral'), 2),
    'referred', (select referred_by is not null from public.profiles where id = v_uid)
  );
end $$;

-- Le filleul saisit le code de son parrain (une seule fois, dans les 14 jours suivant l'inscription).
create or replace function public.apply_referral_code(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles;
  v_parrain uuid;
  v_reward int;
  v_cap int;
  v_month int;
  v_give int;
begin
  if v_uid is null or not public.is_active_user() then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform public.enforce_rate_limit('referral', 10, interval '1 hour');
  select * into v_me from public.profiles where id = v_uid;
  if v_me.referred_by is not null then raise exception 'already_referred' using errcode = 'P0001'; end if;
  if v_me.created_at < now() - interval '14 days' then raise exception 'too_late' using errcode = 'P0001'; end if;
  select id into v_parrain from public.profiles where referral_code = upper(btrim(coalesce(p_code, ''))) and status = 'active';
  if v_parrain is null then raise exception 'invalid_code' using errcode = 'P0001'; end if;
  if v_parrain = v_uid then raise exception 'own_code' using errcode = 'P0001'; end if;

  update public.profiles set referred_by = v_parrain where id = v_uid;

  select coalesce((value ->> 'reward_days')::int, 2), coalesce((value ->> 'monthly_cap_days')::int, 30)
    into v_reward, v_cap from public.app_settings where key = 'referral';
  v_reward := coalesce(v_reward, 2);
  v_cap := coalesce(v_cap, 30);
  -- Jours déjà gagnés ce mois-ci par le parrain (filleuls du mois × récompense).
  select count(*) * v_reward into v_month from public.profiles
   where referred_by = v_parrain and id <> v_uid and created_at > date_trunc('month', now());
  v_give := greatest(0, least(v_reward, v_cap - v_month));
  if v_give > 0 then
    update public.profiles set boost_credit_days = least(365, boost_credit_days + v_give) where id = v_parrain;
    perform public.notify(v_parrain, 'account', 'Nouveau filleul',
      coalesce(nullif(btrim(v_me.full_name), ''), 'Un ami') || ' a rejoint Bitiki avec votre code : ' || v_give || ' jours de boost offerts.', 'referral', null);
  end if;
  return 'ok';
end $$;

-- Utiliser ses jours offerts : sur un article (p_listing) ou sur sa boutique (p_listing nul).
create or replace function public.use_boost_credit(p_listing uuid, p_days int)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_until timestamptz;
begin
  if v_uid is null or not public.is_active_user() then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_days is null or p_days < 1 or p_days > 365 then raise exception 'bad_days' using errcode = '22023'; end if;
  update public.profiles set boost_credit_days = boost_credit_days - p_days
   where id = v_uid and boost_credit_days >= p_days;
  if not found then raise exception 'not_enough_credit' using errcode = 'P0001'; end if;
  if p_listing is not null then
    update public.listings
       set featured_until = greatest(coalesce(featured_until, now()), now()) + make_interval(days => p_days)
     where id = p_listing and seller_id = v_uid and status = 'active'
     returning featured_until into v_until;
  else
    update public.professional_profiles
       set featured_until = greatest(coalesce(featured_until, now()), now()) + make_interval(days => p_days)
     where user_id = v_uid
     returning featured_until into v_until;
  end if;
  if v_until is null then raise exception 'target_not_found' using errcode = 'P0001'; end if;
  return v_until;
end $$;

revoke all on function public.my_referral(), public.apply_referral_code(text), public.use_boost_credit(uuid, int) from public, anon;
grant execute on function public.my_referral(), public.apply_referral_code(text), public.use_boost_credit(uuid, int) to authenticated;

-- ═════════════ 2. Notifications promos et nouveautés ═════════════
-- Type « product » (préférence « Promos et nouveautés » = notify_product). Envoi groupé, une notification par personne.
create or replace function public.broadcast_promo(p_title text, p_body text, p_listing uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n int;
begin
  insert into public.notifications (user_id, type, title, body, entity_type, entity_id)
  select p.id, 'product', left(p_title, 80), left(p_body, 200), case when p_listing is null then 'promo' else 'listing' end, p_listing
    from public.profiles p
    left join public.user_preferences up on up.user_id = p.id
   where p.status = 'active' and coalesce(up.notify_product, true)
   limit 20000;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.broadcast_promo(text, text, uuid) from public, anon, authenticated;

-- Campagne envoyée par l'administrateur depuis le tableau de bord (3 par jour au plus).
create or replace function public.admin_send_campaign(p_title text, p_body text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_title, ''))) < 3 or char_length(btrim(coalesce(p_body, ''))) < 3 then
    raise exception 'bad_campaign' using errcode = '22023';
  end if;
  perform public.enforce_rate_limit('campaign', 3, interval '1 day');
  perform public.log_audit('campaign.send', 'notification', null, jsonb_build_object('title', p_title));
  return public.broadcast_promo(btrim(p_title), btrim(p_body), null);
end $$;
revoke all on function public.admin_send_campaign(text, text) from public, anon;
grant execute on function public.admin_send_campaign(text, text) to authenticated;

-- Chaque jour : s'il y a des promos ou des nouveautés depuis 24 h, une notification automatique.
create or replace function public.send_daily_promos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_promo public.listings;
  v_new int;
begin
  select * into v_promo from public.listings
   where status = 'active' and old_price_gnf is not null and old_price_gnf > price_gnf and created_at > now() - interval '24 hours'
   order by (old_price_gnf - price_gnf)::numeric / old_price_gnf desc
   limit 1;
  select count(*) into v_new from public.listings where status = 'active' and created_at > now() - interval '24 hours';
  if v_promo.id is not null then
    return public.broadcast_promo('Nouvelle promo sur Bitiki',
      v_promo.title || ' : -' || round(100 - v_promo.price_gnf * 100.0 / v_promo.old_price_gnf) || ' %. Et ' || greatest(v_new - 1, 0) || ' autres nouveautés aujourd''hui.',
      v_promo.id);
  elsif v_new >= 3 then
    return public.broadcast_promo('Nouvelle collection', v_new || ' nouveaux articles viennent d''arriver sur Bitiki. Découvrez-les.', null);
  end if;
  return 0;
end $$;
revoke all on function public.send_daily_promos() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('bitiki-daily-promos') where exists (select 1 from cron.job where jobname = 'bitiki-daily-promos');
  perform cron.schedule('bitiki-daily-promos', '0 18 * * *', 'select public.send_daily_promos()');
exception when others then
  raise notice 'pg_cron indisponible ici (base de test) : promos quotidiennes non planifiées';
end $$;
