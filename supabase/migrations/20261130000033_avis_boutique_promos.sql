-- Bitiki lot 2 : avis sur les vendeurs, page boutique (abonnés), codes promo, outils admin (signalements, parrains).

-- ═════════════ Avis (un par commande livrée) ═════════════
create table if not exists public.order_reviews (
  order_id uuid primary key references public.orders (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 600),
  created_at timestamptz not null default now()
);
create index if not exists order_reviews_seller_idx on public.order_reviews (seller_id, created_at desc);
alter table public.order_reviews enable row level security;
drop policy if exists order_reviews_read on public.order_reviews;
create policy order_reviews_read on public.order_reviews for select using (true);
revoke all on public.order_reviews from anon, authenticated;
grant select on public.order_reviews to anon, authenticated;

create or replace function public.review_order(p_order uuid, p_rating int, p_comment text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if auth.uid() is null or not public.is_active_user() then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into o from public.orders where id = p_order;
  if o.id is null or o.buyer_id <> auth.uid() then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.status <> 'delivered' then raise exception 'not_delivered' using errcode = 'P0001'; end if;
  if p_rating not between 1 and 5 then raise exception 'bad_rating' using errcode = '22023'; end if;
  insert into public.order_reviews (order_id, buyer_id, seller_id, rating, comment)
  values (o.id, o.buyer_id, o.seller_id, p_rating, nullif(left(btrim(coalesce(p_comment, '')), 600), ''))
  on conflict (order_id) do update set rating = excluded.rating, comment = excluded.comment, created_at = now();
  perform public.notify(o.seller_id, 'new_review', 'Nouvel avis', 'Un client vous a donné ' || p_rating || ' étoile' || case when p_rating > 1 then 's' else '' end || '.', 'order', o.id);
end $$;

-- ═════════════ Boutique : abonnés ═════════════
create table if not exists public.shop_follows (
  user_id uuid not null references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, seller_id),
  check (user_id <> seller_id)
);
alter table public.shop_follows enable row level security;
drop policy if exists shop_follows_own on public.shop_follows;
create policy shop_follows_own on public.shop_follows for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.shop_follows from anon, authenticated;
grant select, insert, delete on public.shop_follows to authenticated;

-- Fiche boutique publique : identité, badge, note, chiffres, derniers avis.
create or replace function public.shop_profile(p_seller uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'name', coalesce(nullif(pp.display_name, ''), p.full_name),
    'avatar', coalesce(pp.logo_path, p.avatar_path),
    'avatar_bucket', case when pp.logo_path is not null then 'pro-media' else 'avatars' end,
    'cover', p.cover_path,
    'city', p.city,
    'country', p.country_code,
    'verified', coalesce(pp.identity_verified or pp.company_verified, false),
    'since', p.created_at,
    'rating', (select round(avg(rating)::numeric, 1) from public.order_reviews where seller_id = p.id),
    'reviews', (select count(*) from public.order_reviews where seller_id = p.id),
    'products', (select count(*) from public.listings where seller_id = p.id and status = 'active'),
    'sales', (select count(*) from public.orders where seller_id = p.id and status = 'delivered'),
    'followers', (select count(*) from public.shop_follows where seller_id = p.id),
    'following', exists (select 1 from public.shop_follows where seller_id = p.id and user_id = auth.uid()),
    'last_reviews', coalesce((select jsonb_agg(r order by (r ->> 'created_at') desc) from (
        select jsonb_build_object('rating', rv.rating, 'comment', rv.comment, 'created_at', rv.created_at,
                                  'name', split_part(coalesce(b.full_name, 'Client'), ' ', 1)) r
          from public.order_reviews rv join public.profiles b on b.id = rv.buyer_id
         where rv.seller_id = p.id order by rv.created_at desc limit 20) x), '[]'::jsonb)
  )
  from public.profiles p
  left join public.professional_profiles pp on pp.user_id = p.id
  where p.id = p_seller and p.status = 'active';
$$;

-- ═════════════ Codes promo (créés par chaque vendeur) ═════════════
create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9]{3,16}$'),
  percent smallint not null check (percent between 5 and 90),
  ends_at timestamptz,
  active boolean not null default true,
  uses int not null default 0,
  created_at timestamptz not null default now(),
  unique (seller_id, code)
);
alter table public.promo_codes enable row level security;
drop policy if exists promo_codes_own on public.promo_codes;
create policy promo_codes_own on public.promo_codes for all to authenticated
  using (seller_id = (select auth.uid())) with check (seller_id = (select auth.uid()));
revoke all on public.promo_codes from anon, authenticated;
grant select, insert, delete on public.promo_codes to authenticated;
grant update (code, percent, ends_at, active) on public.promo_codes to authenticated;

alter table public.orders add column if not exists discount_gnf bigint not null default 0;
alter table public.orders add column if not exists promo_code text;

-- Vérifie un code pour les articles du panier : renvoie le pourcentage et le vendeur concerné.
create or replace function public.check_promo(p_code text, p_sellers uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('seller_id', seller_id, 'percent', percent, 'code', code)
     from public.promo_codes
    where code = upper(btrim(coalesce(p_code, ''))) and active and (ends_at is null or ends_at > now())
      and seller_id = any (p_sellers) limit 1), 'null'::jsonb);
$$;

-- Commande avec code promo : même contrôle que place_order, réduction appliquée à la commande du vendeur du code.
create or replace function public.place_order_promo(p_items jsonb, p_address text, p_phone text, p_note text, p_promo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_res jsonb;
  v_promo public.promo_codes;
  v_order public.orders;
  v_disc bigint;
begin
  v_res := public.place_order(p_items, p_address, p_phone, p_note);
  select * into v_promo from public.promo_codes
   where code = upper(btrim(coalesce(p_promo, ''))) and active and (ends_at is null or ends_at > now())
     and seller_id in (select o.seller_id from public.orders o where o.id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_res) x))
   limit 1;
  if v_promo.id is null then return v_res; end if;
  select o.* into v_order from public.orders o
   where o.id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_res) x) and o.seller_id = v_promo.seller_id;
  if v_order.id is null then return v_res; end if;
  v_disc := floor(v_order.total_gnf * v_promo.percent / 100.0);
  update public.orders set discount_gnf = v_disc, total_gnf = total_gnf - v_disc, promo_code = v_promo.code where id = v_order.id;
  update public.promo_codes set uses = uses + 1 where id = v_promo.id;
  return v_res;
end $$;

-- ═════════════ Admin : signalements, parrains, récompenses ═════════════
create or replace function public.admin_reports()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by (x ->> 'created_at') desc) from (
    select jsonb_build_object('id', r.id, 'reason', r.reason, 'description', r.description, 'status', r.status,
             'created_at', r.created_at, 'target_id', r.target_id, 'target_type', r.target_type,
             'reporter', rp.full_name, 'target', tp.full_name) x
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      left join public.profiles tp on tp.id = r.target_id
     where r.status in ('open', 'in_review')
     order by r.created_at desc limit 50) s), '[]'::jsonb);
end $$;

create or replace function public.admin_referral_leaders()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x order by (x ->> 'total')::int desc) from (
    select jsonb_build_object('id', p.id, 'name', p.full_name, 'code', p.referral_code,
             'total', (select count(*) from public.profiles f where f.referred_by = p.id),
             'month', (select count(*) from public.profiles f where f.referred_by = p.id and f.created_at > date_trunc('month', now())),
             'credit', p.boost_credit_days) x
      from public.profiles p
     where exists (select 1 from public.profiles f where f.referred_by = p.id)
     order by (select count(*) from public.profiles f where f.referred_by = p.id) desc limit 30) s), '[]'::jsonb);
end $$;

-- Récompense décidée par l'admin : jours de boost offerts (+ notification).
create or replace function public.admin_grant_boost_days(p_user uuid, p_days int, p_message text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_days not between 1 and 90 then raise exception 'bad_days' using errcode = '22023'; end if;
  update public.profiles set boost_credit_days = least(365, boost_credit_days + p_days) where id = p_user;
  perform public.notify(p_user, 'account', 'Récompense Bitiki',
    coalesce(nullif(btrim(p_message), ''), 'Bravo ! Vous recevez ' || p_days || ' jours de boost offerts.'), 'referral', null);
  perform public.log_audit('reward.boost_days', 'profile', p_user, jsonb_build_object('days', p_days));
end $$;

revoke all on function public.review_order(uuid, int, text), public.shop_profile(uuid), public.check_promo(text, uuid[]),
  public.place_order_promo(jsonb, text, text, text, text), public.admin_reports(), public.admin_referral_leaders(),
  public.admin_grant_boost_days(uuid, int, text) from public, anon;
grant execute on function public.review_order(uuid, int, text), public.shop_profile(uuid), public.check_promo(text, uuid[]),
  public.place_order_promo(jsonb, text, text, text, text), public.admin_reports(), public.admin_referral_leaders(),
  public.admin_grant_boost_days(uuid, int, text) to authenticated;
