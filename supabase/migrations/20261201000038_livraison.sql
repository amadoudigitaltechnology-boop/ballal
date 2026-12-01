-- Livraison complète : livreurs vérifiés (badge payant), offres de course envoyées par le vendeur à 3-4 livreurs,
-- le premier qui accepte prend la course, position GPS en direct, « Livré » par le livreur puis confirmation du vendeur,
-- messagerie entre acheteur, vendeur et livreur.
alter table public.couriers add column if not exists country_code text;
alter table public.couriers add column if not exists verified boolean not null default false;
alter table public.couriers add column if not exists lat double precision;
alter table public.couriers add column if not exists lng double precision;
alter table public.couriers add column if not exists location_at timestamptz;
update public.couriers c set country_code = p.country_code from public.profiles p where p.id = c.user_id and c.country_code is null;

-- Le livreur ne peut pas se déclarer vérifié lui-même ni changer son pays : on fige ces colonnes.
create or replace function public.courier_country(p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select country_code from public.profiles where id = p_user
$$;
-- Déclencheur sans privilèges : current_user vaut « authenticated » pour une écriture directe de l'application,
-- et le propriétaire pour les fonctions du serveur (position GPS, badge).
create or replace function public.couriers_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.country_code := public.courier_country(new.user_id);
    if tg_op = 'INSERT' then new.verified := false; new.lat := null; new.lng := null; new.location_at := null;
    else new.verified := old.verified; new.lat := old.lat; new.lng := old.lng; new.location_at := old.location_at; end if;
  end if;
  return new;
end $$;
drop trigger if exists couriers_guard on public.couriers;
create trigger couriers_guard before insert or update on public.couriers for each row execute function public.couriers_guard();

-- Seuls les livreurs vérifiés et disponibles sont visibles (et soi-même) ; la position n'est jamais lisible directement.
drop policy if exists couriers_read on public.couriers;
create policy couriers_read on public.couriers for select to authenticated using ((active and verified) or user_id = (select auth.uid()));
revoke select on public.couriers from authenticated;
grant select (user_id, full_name, phone, city, vehicle, active, created_at, country_code, verified) on public.couriers to authenticated;

alter table public.orders add column if not exists courier_delivered_at timestamptz;

create table if not exists public.delivery_offers (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  courier_id uuid not null references public.couriers (user_id) on delete cascade,
  fee_gnf bigint not null check (fee_gnf >= 0 and fee_gnf <= 5000000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (order_id, courier_id)
);
-- Fonctions d'aide (sans récursion entre les règles d'accès de orders et delivery_offers).
create or replace function public.is_order_seller(p_order uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders where id = p_order and seller_id = auth.uid())
$$;
create or replace function public.has_pending_offer(p_order uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.delivery_offers where order_id = p_order and courier_id = auth.uid() and status = 'pending')
$$;
grant execute on function public.is_order_seller(uuid), public.has_pending_offer(uuid) to authenticated;
create index if not exists delivery_offers_courier_idx on public.delivery_offers (courier_id, status);
alter table public.delivery_offers enable row level security;
drop policy if exists delivery_offers_read on public.delivery_offers;
create policy delivery_offers_read on public.delivery_offers for select to authenticated using (
  courier_id = (select auth.uid()) or public.is_order_seller(order_id));
revoke all on public.delivery_offers from anon, authenticated;
grant select on public.delivery_offers to authenticated;

-- Un livreur qui a reçu une offre voit la commande (adresse) avant d'accepter.
drop policy if exists orders_offer on public.orders;
create policy orders_offer on public.orders for select to authenticated using (public.has_pending_offer(id));
drop policy if exists order_items_offer on public.order_items;
create policy order_items_offer on public.order_items for select to authenticated using (public.has_pending_offer(order_id));

-- Le vendeur envoie son offre (prix par livreur) à 1-5 livreurs vérifiés de son pays.
create or replace function public.offer_delivery(p_order uuid, p_couriers uuid[], p_fees bigint[])
returns integer language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_cc text; i int; n int := 0;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform public.enforce_rate_limit('delivery_offers', 30, interval '1 hour');
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.seller_id <> auth.uid() then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.status <> 'confirmed' or o.courier_id is not null then raise exception 'bad_status' using errcode = 'P0001'; end if;
  if p_couriers is null or array_length(p_couriers, 1) is null or array_length(p_couriers, 1) > 5
     or array_length(p_fees, 1) is distinct from array_length(p_couriers, 1) then raise exception 'bad_request' using errcode = '22023'; end if;
  select country_code into v_cc from public.profiles where id = auth.uid();
  for i in 1 .. array_length(p_couriers, 1) loop
    if p_fees[i] is null or p_fees[i] < 0 or p_fees[i] > 5000000 then raise exception 'bad_fee' using errcode = '22023'; end if;
    if p_couriers[i] = auth.uid() or p_couriers[i] = o.buyer_id then continue; end if;
    if not exists (select 1 from public.couriers c where c.user_id = p_couriers[i] and c.active and c.verified and c.country_code is not distinct from v_cc) then continue; end if;
    insert into public.delivery_offers (order_id, courier_id, fee_gnf) values (p_order, p_couriers[i], p_fees[i])
    on conflict (order_id, courier_id) do update set fee_gnf = excluded.fee_gnf, status = 'pending', created_at = now();
    perform public.notify(p_couriers[i], 'new_request', 'Nouvelle course proposée',
      'Course de livraison proposée à ' || p_fees[i] || ' GNF : ' || left(o.delivery_address, 60) || '. Le premier qui accepte la prend.', 'order', p_order);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'courier_unavailable' using errcode = 'P0002'; end if;
  return n;
end $$;

-- Le livreur accepte ou refuse. Le premier qui accepte prend la course ; les autres offres sont annulées.
create or replace function public.respond_offer(p_offer uuid, p_accept boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare f public.delivery_offers; o public.orders;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into f from public.delivery_offers where id = p_offer and courier_id = auth.uid();
  if f.id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into o from public.orders where id = f.order_id for update;
  if f.status <> 'pending' or o.courier_id is not null or o.status <> 'confirmed' then
    update public.delivery_offers set status = 'cancelled' where id = p_offer and status = 'pending';
    return 'taken';
  end if;
  if not p_accept then
    update public.delivery_offers set status = 'declined' where id = p_offer;
    perform public.notify(o.seller_id, 'request_update', 'Course refusée', 'Un livreur a refusé votre course. Proposez-la à un autre livreur.', 'order', o.id);
    return 'declined';
  end if;
  if not exists (select 1 from public.couriers where user_id = auth.uid() and verified and active) then raise exception 'courier_unavailable' using errcode = 'P0002'; end if;
  update public.delivery_offers set status = case when id = p_offer then 'accepted' else 'cancelled' end where order_id = o.id and status = 'pending';
  update public.orders set courier_id = auth.uid(), delivery_fee_gnf = f.fee_gnf, status = 'shipping', updated_at = now() where id = o.id;
  perform public.notify(o.seller_id, 'request_update', 'Livreur trouvé', 'Un livreur a accepté votre course et arrive pour récupérer la commande.', 'order', o.id);
  perform public.notify(o.buyer_id, 'request_update', 'Commande en livraison', 'Un livreur apporte votre commande. Suivez-le en direct sur la carte.', 'order', o.id);
  return 'accepted';
end $$;

-- Position GPS du livreur pendant ses courses.
create or replace function public.courier_location(p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'bad_location' using errcode = '22023'; end if;
  update public.couriers set lat = p_lat, lng = p_lng, location_at = now() where user_id = auth.uid();
end $$;

-- Position du livreur d'une commande, pour l'acheteur et le vendeur (pendant la livraison seulement).
create or replace function public.order_courier(p_order uuid)
returns table (user_id uuid, full_name text, phone text, vehicle text, verified boolean, lat double precision, lng double precision, location_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.user_id, c.full_name, c.phone, c.vehicle, c.verified,
         case when o.status = 'shipping' then c.lat end, case when o.status = 'shipping' then c.lng end, case when o.status = 'shipping' then c.location_at end
    from public.orders o join public.couriers c on c.user_id = o.courier_id
   where o.id = p_order and auth.uid() in (o.buyer_id, o.seller_id, o.courier_id)
$$;

-- Le livreur signale « Livré » ; le vendeur confirme ensuite la livraison.
create or replace function public.courier_delivered(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or o.courier_id is distinct from auth.uid() then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.status <> 'shipping' then raise exception 'bad_status' using errcode = 'P0001'; end if;
  update public.orders set courier_delivered_at = now(), updated_at = now() where id = p_order;
  perform public.notify(o.seller_id, 'request_update', 'Commande livrée par le livreur', 'Le livreur indique avoir livré la commande. Confirmez la livraison.', 'order', p_order);
  perform public.notify(o.buyer_id, 'request_update', 'Commande livrée', 'Le livreur indique vous avoir remis la commande.', 'order', p_order);
end $$;

-- Messagerie entre les trois personnes d'une commande (acheteur, vendeur, livreur).
create or replace function public.start_order_conversation(p_order uuid, p_with uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_conv uuid; v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_active_user() then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into o from public.orders where id = p_order;
  if o.id is null or v_uid not in (o.buyer_id, o.seller_id, coalesce(o.courier_id, o.buyer_id))
     or p_with not in (o.buyer_id, o.seller_id, coalesce(o.courier_id, o.buyer_id)) or p_with = v_uid then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select id into v_conv from public.conversations
   where request_id is null and listing_id is null
     and ((client_id = v_uid and professional_id = p_with) or (client_id = p_with and professional_id = v_uid)) limit 1;
  if v_conv is null then
    insert into public.conversations (client_id, professional_id, created_by) values (v_uid, p_with, v_uid) returning id into v_conv;
    insert into public.conversation_members (conversation_id, user_id, member_role) values (v_conv, v_uid, 'client'), (v_conv, p_with, 'professional');
  end if;
  return v_conv;
end $$;

revoke all on function public.offer_delivery(uuid, uuid[], bigint[]), public.respond_offer(uuid, boolean), public.courier_location(double precision, double precision),
  public.order_courier(uuid), public.courier_delivered(uuid), public.start_order_conversation(uuid, uuid) from public, anon;
grant execute on function public.offer_delivery(uuid, uuid[], bigint[]), public.respond_offer(uuid, boolean), public.courier_location(double precision, double precision),
  public.order_courier(uuid), public.courier_delivered(uuid), public.start_order_conversation(uuid, uuid) to authenticated;
revoke all on function public.courier_country(uuid) from public, anon;
grant execute on function public.courier_country(uuid) to authenticated;

-- L'ancienne attribution directe exige maintenant un livreur vérifié du même pays.
create or replace function public.assign_courier(p_order uuid, p_courier uuid, p_fee_gnf bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.offer_delivery(p_order, array[p_courier], array[p_fee_gnf]);
end $$;

-- Badge livreur : la vérification payée (6 $) active aussi le badge du livreur.
create or replace function public.courier_badge_on_verify() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and new.main_trade = 'livreur' then
    update public.couriers set verified = true where user_id = new.user_id;
    perform public.notify(new.user_id, 'account', 'Livreur vérifié', 'Votre badge de livreur vérifié est actif : vous pouvez recevoir des courses.', null, null);
  elsif new.status <> 'approved' and old.status = 'approved' and new.main_trade = 'livreur' then
    update public.couriers set verified = false where user_id = new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists courier_badge_on_verify on public.verification_documents;
create trigger courier_badge_on_verify after update of status on public.verification_documents for each row execute function public.courier_badge_on_verify();
revoke all on function public.courier_badge_on_verify() from public, anon, authenticated;
