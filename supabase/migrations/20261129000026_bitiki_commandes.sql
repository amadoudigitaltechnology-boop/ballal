-- BITIKI (ex-Ballal) — Favoris, commandes et suivi de livraison.
-- Paiement à la livraison pour commencer. Les prix viennent TOUJOURS de la base (jamais du téléphone).

-- ═══ Prix barré (promotion) ═══
alter table public.listings add column if not exists old_price_gnf bigint check (old_price_gnf is null or old_price_gnf > 0);

-- ═══ Favoris ═══
create table if not exists public.favorite_listings (
  user_id uuid not null references auth.users(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
alter table public.favorite_listings enable row level security;
drop policy if exists fav_own_select on public.favorite_listings;
create policy fav_own_select on public.favorite_listings for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists fav_own_insert on public.favorite_listings;
create policy fav_own_insert on public.favorite_listings for insert to authenticated with check (user_id = (select auth.uid()) and public.is_active_user());
drop policy if exists fav_own_delete on public.favorite_listings;
create policy fav_own_delete on public.favorite_listings for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.favorite_listings from anon;
grant select, insert, delete on public.favorite_listings to authenticated;

-- ═══ Commandes ═══
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('BTK' || lpad((floor(random() * 100000000))::bigint::text, 8, '0')),
  buyer_id uuid not null references auth.users(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'shipping', 'delivered', 'cancelled')),
  payment_method text not null default 'cod' check (payment_method in ('cod', 'online')),
  total_gnf bigint not null check (total_gnf > 0),
  delivery_address text not null check (char_length(delivery_address) between 3 and 300),
  delivery_phone text not null check (delivery_phone ~ '^\+?[0-9 ]{8,20}$'),
  note text check (note is null or char_length(note) <= 500),
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_buyer_idx on public.orders (buyer_id, created_at desc);
create index if not exists orders_seller_idx on public.orders (seller_id, created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  listing_id uuid references public.listings(id) on delete set null,
  title text not null,
  photo text,
  unit_price_gnf bigint not null check (unit_price_gnf > 0),
  quantity int not null check (quantity between 1 and 99)
);
create index if not exists order_items_order_idx on public.order_items (order_id);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
drop policy if exists orders_parties on public.orders;
create policy orders_parties on public.orders for select to authenticated
  using (buyer_id = (select auth.uid()) or seller_id = (select auth.uid()) or public.is_admin());
drop policy if exists order_items_parties on public.order_items;
create policy order_items_parties on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                  and (o.buyer_id = (select auth.uid()) or o.seller_id = (select auth.uid()) or public.is_admin())));
-- Aucune écriture directe : tout passe par les fonctions ci-dessous.
revoke all on public.orders, public.order_items from anon, authenticated;
grant select on public.orders, public.order_items to authenticated;

-- ═══ Passer commande : le panier est découpé par vendeur, une commande par vendeur. ═══
create or replace function public.place_order(p_items jsonb, p_address text, p_phone text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_listing public.listings;
  v_qty int;
  v_order uuid;
  v_orders jsonb := '[]'::jsonb;
  v_seller uuid;
  v_total bigint;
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
    insert into _cart values (v_listing.id, v_listing.seller_id, v_listing.title, v_listing.photos[1], v_listing.price_gnf, v_qty);
  end loop;

  for v_seller in select distinct seller_id from _cart loop
    select sum(price * qty) into v_total from _cart where seller_id = v_seller;
    insert into public.orders (buyer_id, seller_id, total_gnf, delivery_address, delivery_phone, note)
    values (v_uid, v_seller, v_total, p_address, p_phone, p_note) returning id into v_order;
    insert into public.order_items (order_id, listing_id, title, photo, unit_price_gnf, quantity)
    select v_order, listing_id, title, photo, price, sum(qty)::int from _cart where seller_id = v_seller
     group by listing_id, title, photo, price;
    perform public.notify(v_seller, 'new_request', 'Nouvelle commande',
      'Vous avez reçu une commande de ' || v_total || ' GNF. Confirmez-la vite !', 'order', v_order);
    v_orders := v_orders || jsonb_build_object('id', v_order, 'total_gnf', v_total);
  end loop;
  return v_orders;
end $$;
revoke execute on function public.place_order(jsonb, text, text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text, text) to authenticated;

-- ═══ Suivi : le vendeur fait avancer la commande ; l'acheteur peut annuler tant qu'elle n'est pas expédiée. ═══
create or replace function public.update_order_status(p_order uuid, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_uid uuid := auth.uid(); ok boolean := false;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_uid = o.seller_id then
    ok := (o.status = 'pending' and p_status in ('confirmed', 'cancelled'))
       or (o.status = 'confirmed' and p_status in ('shipping', 'cancelled'))
       or (o.status = 'shipping' and p_status = 'delivered');
  elsif v_uid = o.buyer_id then
    ok := o.status in ('pending', 'confirmed') and p_status = 'cancelled';
  end if;
  if not ok then raise exception 'forbidden_transition' using errcode = '42501'; end if;
  update public.orders
     set status = p_status, updated_at = now(),
         cancel_reason = case when p_status = 'cancelled' then nullif(left(btrim(coalesce(p_reason, '')), 300), '') else cancel_reason end
   where id = p_order;
  perform public.notify(case when v_uid = o.seller_id then o.buyer_id else o.seller_id end, 'request_update',
    'Commande ' || o.code,
    case p_status when 'confirmed' then 'Votre commande est confirmée par le vendeur.'
                  when 'shipping' then 'Votre commande est en cours de livraison.'
                  when 'delivered' then 'Votre commande est livrée. Merci pour votre achat !'
                  else 'La commande a été annulée.' end,
    'order', p_order);
end $$;
revoke execute on function public.update_order_status(uuid, text, text) from public, anon;
grant execute on function public.update_order_status(uuid, text, text) to authenticated;

-- ═══ Statistiques de l'Espace vendeur ═══
create or replace function public.seller_stats()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'products', (select count(*) from public.listings where seller_id = auth.uid() and status <> 'removed'),
    'orders', (select count(*) from public.orders where seller_id = auth.uid()),
    'pending', (select count(*) from public.orders where seller_id = auth.uid() and status = 'pending'),
    'views', (select coalesce(sum(views), 0) from public.listings where seller_id = auth.uid()),
    'revenue', (select coalesce(sum(total_gnf), 0) from public.orders where seller_id = auth.uid() and status = 'delivered'));
$$;
revoke execute on function public.seller_stats() from public, anon;
grant execute on function public.seller_stats() to authenticated;

-- Le prix barré doit être supérieur au prix (sinon il est ignoré).
create or replace function public.listing_check_old_price()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.old_price_gnf is not null and new.old_price_gnf <= new.price_gnf then new.old_price_gnf := null; end if;
  return new;
end $$;
drop trigger if exists listing_old_price on public.listings;
create trigger listing_old_price before insert or update on public.listings for each row execute function public.listing_check_old_price();

-- ═══ Fil du Marketplace : ajoute le prix barré ═══
drop function if exists public.market_feed(text, text, uuid, int, int, uuid);
create function public.market_feed(p_category text default null, p_query text default null, p_seller uuid default null,
                                   p_limit int default 30, p_offset int default 0, p_id uuid default null)
returns table(id uuid, seller_id uuid, seller_name text, seller_avatar text, title text, description text, price_gnf bigint,
              category text, condition text, location_name text, photos text[], status text, views integer,
              created_at timestamptz, featured boolean, old_price_gnf bigint)
language sql stable security definer set search_path = '' as $fn$
  select l.id, l.seller_id,
         coalesce(nullif(pp.display_name, ''), p.full_name, 'Vendeur'),
         coalesce(pp.logo_path, p.avatar_path),
         l.title, l.description, l.price_gnf, l.category, l.condition, l.location_name, l.photos,
         l.status, l.views, l.created_at,
         coalesce(l.featured_until > now(), false), l.old_price_gnf
    from public.listings l
    join public.profiles p on p.id = l.seller_id
     and p.country_code = coalesce((select me.country_code from public.profiles me where me.id = auth.uid()), 'GN')
    left join public.professional_profiles pp on pp.user_id = l.seller_id
   where auth.uid() is not null
     and ((l.status = 'active' and p.status = 'active') or l.seller_id = auth.uid())
     and (p_seller is null or l.seller_id = p_seller)
     and (p_id is null or l.id = p_id)
     and (p_category is null or l.category = p_category)
     and (p_query is null or l.title ilike '%' || replace(replace(left(p_query, 60), '%', ''), '_', '') || '%')
     and not public.is_blocked_between(auth.uid(), l.seller_id)
   order by (l.featured_until > now()) desc nulls last, l.created_at desc
   limit least(greatest(p_limit, 1), 60) offset greatest(p_offset, 0)
$fn$;
revoke execute on function public.market_feed(text, text, uuid, int, int, uuid) from public, anon;
grant execute on function public.market_feed(text, text, uuid, int, int, uuid) to authenticated;
