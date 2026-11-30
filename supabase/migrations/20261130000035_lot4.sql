-- Bitiki lot 4 : vidéos d'articles, points de fidélité, achat groupé, livreurs.

-- ═════════════ Vidéos courtes (MP4, 20 Mo max) ═════════════
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'],
       file_size_limit = 20971520
 where id = 'market';
alter table public.listings add column if not exists video_path text;
alter table public.listings drop constraint if exists listings_video_path_check;
alter table public.listings add constraint listings_video_path_check
  check (video_path is null or (char_length(video_path) <= 300 and split_part(video_path, '/', 1) = seller_id::text));

-- ═════════════ Points de fidélité ═════════════
-- 1 point par dollar dépensé, crédité à la livraison. 50 points = 1 jour de boost offert.
alter table public.profiles add column if not exists loyalty_points integer not null default 0;
alter table public.profiles drop constraint if exists profiles_loyalty_points_check;
alter table public.profiles add constraint profiles_loyalty_points_check check (loyalty_points >= 0);

create or replace function public.order_loyalty()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_rate numeric; v_pts int;
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    select coalesce((value #>> '{}')::numeric, 8800) into v_rate from public.app_settings where key = 'gnf_per_usd';
    v_pts := greatest(1, floor(new.total_gnf / coalesce(v_rate, 8800))::int);
    update public.profiles set loyalty_points = loyalty_points + v_pts where id = new.buyer_id;
    perform public.notify(new.buyer_id, 'account', 'Points de fidélité', 'Vous gagnez ' || v_pts || ' point' || case when v_pts > 1 then 's' else '' end || ' avec votre commande.', 'order', new.id);
  end if;
  return new;
end $$;
drop trigger if exists order_loyalty on public.orders;
create trigger order_loyalty after update of status on public.orders for each row execute function public.order_loyalty();
revoke all on function public.order_loyalty() from public, anon, authenticated;

create or replace function public.redeem_points(p_days int)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_active_user() then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_days is null or p_days < 1 or p_days > 60 then raise exception 'bad_days' using errcode = '22023'; end if;
  update public.profiles set loyalty_points = loyalty_points - p_days * 50, boost_credit_days = least(365, boost_credit_days + p_days)
   where id = auth.uid() and loyalty_points >= p_days * 50;
  if not found then raise exception 'not_enough_points' using errcode = 'P0001'; end if;
  return p_days;
end $$;

-- ═════════════ Achat groupé ═════════════
-- Le vendeur fixe un prix groupé et un nombre d'acheteurs ; quand le groupe est complet, chaque membre a 48 h pour commander à ce prix.
alter table public.listings add column if not exists group_price_gnf bigint;
alter table public.listings add column if not exists group_size smallint;
alter table public.listings drop constraint if exists listings_group_check;
alter table public.listings add constraint listings_group_check check (
  (group_price_gnf is null and group_size is null)
  or (group_price_gnf > 0 and group_price_gnf < price_gnf and group_size between 2 and 20));

create table if not exists public.group_members (
  listing_id uuid not null references public.listings (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (listing_id, user_id)
);
create table if not exists public.group_deals (
  listing_id uuid not null references public.listings (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  primary key (listing_id, user_id)
);
alter table public.group_members enable row level security;
alter table public.group_deals enable row level security;
drop policy if exists group_members_read on public.group_members;
create policy group_members_read on public.group_members for select to authenticated using (true);
drop policy if exists group_deals_own on public.group_deals;
create policy group_deals_own on public.group_deals for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.group_members, public.group_deals from anon, authenticated;
grant select on public.group_members, public.group_deals to authenticated;

create or replace function public.join_group(p_listing uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_l public.listings; v_n int;
begin
  if auth.uid() is null or not public.is_active_user() then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform public.enforce_rate_limit('group', 20, interval '1 hour');
  select * into v_l from public.listings where id = p_listing and status = 'active';
  if v_l.id is null or v_l.group_size is null then raise exception 'no_group' using errcode = 'P0002'; end if;
  if v_l.seller_id = auth.uid() then raise exception 'own_listing' using errcode = '22023'; end if;
  insert into public.group_members (listing_id, user_id) values (p_listing, auth.uid()) on conflict do nothing;
  select count(*) into v_n from public.group_members where listing_id = p_listing;
  if v_n >= v_l.group_size then
    -- Groupe complet : prix groupé débloqué 48 h pour chaque membre, puis un nouveau groupe démarre.
    insert into public.group_deals (listing_id, user_id, expires_at)
    select listing_id, user_id, now() + interval '48 hours' from public.group_members where listing_id = p_listing
    on conflict (listing_id, user_id) do update set expires_at = excluded.expires_at;
    insert into public.notifications (user_id, type, title, body, entity_type, entity_id)
    select user_id, 'product', 'Groupe complet', 'Le prix groupé est débloqué pour « ' || left(v_l.title, 50) || ' ». Commandez dans les 48 h.', 'listing', p_listing
      from public.group_members where listing_id = p_listing;
    perform public.notify(v_l.seller_id, 'new_request', 'Achat groupé complet', v_n || ' acheteurs ont rejoint le groupe pour « ' || left(v_l.title, 50) || ' ».', 'listing', p_listing);
    delete from public.group_members where listing_id = p_listing;
    return jsonb_build_object('count', v_n, 'size', v_l.group_size, 'complete', true);
  end if;
  return jsonb_build_object('count', v_n, 'size', v_l.group_size, 'complete', false);
end $$;

-- ═════════════ Livreurs ═════════════
create table if not exists public.couriers (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 80),
  phone text not null check (phone ~ '^\+?[0-9 ]{8,20}$'),
  city text not null check (char_length(city) between 2 and 80),
  vehicle text not null default 'moto' check (vehicle in ('moto', 'voiture', 'velo', 'tricycle')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.couriers enable row level security;
drop policy if exists couriers_read on public.couriers;
create policy couriers_read on public.couriers for select to authenticated using (active or user_id = (select auth.uid()));
drop policy if exists couriers_own on public.couriers;
create policy couriers_own on public.couriers for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists couriers_own_update on public.couriers;
create policy couriers_own_update on public.couriers for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.couriers from anon, authenticated;
grant select, insert, update on public.couriers to authenticated;

alter table public.orders add column if not exists courier_id uuid references public.couriers (user_id) on delete set null;
alter table public.orders add column if not exists delivery_fee_gnf bigint not null default 0;
drop policy if exists orders_courier on public.orders;
create policy orders_courier on public.orders for select to authenticated using (courier_id = (select auth.uid()));
drop policy if exists order_items_courier on public.order_items;
create policy order_items_courier on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_items.order_id and o.courier_id = (select auth.uid())));

create or replace function public.assign_courier(p_order uuid, p_courier uuid, p_fee_gnf bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into o from public.orders where id = p_order;
  if o.id is null or o.seller_id <> auth.uid() then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.status not in ('confirmed', 'shipping') then raise exception 'bad_status' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.couriers where user_id = p_courier and active) then raise exception 'courier_unavailable' using errcode = 'P0002'; end if;
  if p_fee_gnf is null or p_fee_gnf < 0 or p_fee_gnf > 5000000 then raise exception 'bad_fee' using errcode = '22023'; end if;
  update public.orders set courier_id = p_courier, delivery_fee_gnf = p_fee_gnf, status = 'shipping', updated_at = now() where id = p_order;
  perform public.notify(p_courier, 'new_request', 'Nouvelle livraison', 'Une commande vous est confiée : ' || left(o.delivery_address, 80) || '.', 'order', p_order);
  perform public.notify(o.buyer_id, 'request_update', 'Commande en livraison', 'Un livreur apporte votre commande.', 'order', p_order);
end $$;

revoke all on function public.redeem_points(int), public.join_group(uuid), public.assign_courier(uuid, uuid, bigint) from public, anon;
grant execute on function public.redeem_points(int), public.join_group(uuid), public.assign_courier(uuid, uuid, bigint) to authenticated;

-- Commande : prix groupé appliqué automatiquement.
CREATE OR REPLACE FUNCTION public.place_order(p_items jsonb, p_address text, p_phone text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_listing public.listings;
  v_qty int;
  v_order uuid;
  v_orders jsonb := '[]'::jsonb;
  v_seller uuid;
  v_total bigint;
  v_count int;
begin
  if v_uid is null or not public.is_active_user() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.enforce_rate_limit('orders', 15, interval '1 hour');
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'bad_items' using errcode = '22023';
  end if;
  p_address := btrim(coalesce(p_address, ''));
  p_phone := btrim(coalesce(p_phone, ''));
  if char_length(p_address) < 3 or char_length(p_address) > 300 then raise exception 'bad_address' using errcode = '22023'; end if;
  if p_phone !~ '^\+?[0-9 ]{8,20}$' then raise exception 'bad_phone' using errcode = '22023'; end if;
  p_note := nullif(left(btrim(coalesce(p_note, '')), 500), '');

  create temp table if not exists _cart (listing_id uuid, seller_id uuid, title text, photo text, price bigint, qty int) on commit drop;
  truncate _cart;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := least(greatest(coalesce((v_item ->> 'quantity')::int, 1), 1), 99);
    select * into v_listing from public.listings where id = (v_item ->> 'listing_id')::uuid;
    if v_listing.id is null or v_listing.status <> 'active' then raise exception 'listing_unavailable' using errcode = 'P0002'; end if;
    if v_listing.seller_id = v_uid then raise exception 'own_listing' using errcode = '22023'; end if;
    if public.is_blocked_between(v_uid, v_listing.seller_id) then raise exception 'blocked' using errcode = '42501'; end if;
    -- Prix groupé si l'acheteur a un groupe complet encore valable pour cet article.
    insert into _cart values (v_listing.id, v_listing.seller_id, v_listing.title, v_listing.photos[1],
      case when v_listing.group_price_gnf is not null and exists (select 1 from public.group_deals g where g.listing_id = v_listing.id and g.user_id = v_uid and g.expires_at > now())
           then v_listing.group_price_gnf else v_listing.price_gnf end, v_qty);
  end loop;

  for v_seller in select distinct seller_id from _cart loop
    select sum(price * qty), sum(qty) into v_total, v_count from _cart where seller_id = v_seller;
    insert into public.orders (buyer_id, seller_id, total_gnf, delivery_address, delivery_phone, note)
    values (v_uid, v_seller, v_total, p_address, p_phone, p_note) returning id into v_order;
    insert into public.order_items (order_id, listing_id, title, photo, unit_price_gnf, quantity)
    select v_order, listing_id, title, photo, price, sum(qty)::int from _cart where seller_id = v_seller
     group by listing_id, title, photo, price;
    perform public.notify(v_seller, 'new_request', 'Nouvelle commande',
      'Vous avez reçu une commande de ' || v_count || ' article' || case when v_count > 1 then 's' else '' end || '. Confirmez-la vite !', 'order', v_order);
    v_orders := v_orders || jsonb_build_object('id', v_order, 'total_gnf', v_total);
  end loop;
  return v_orders;
end $function$;
