-- Course diffusée v2 : temps estimé (calculé par l'app), adresse de départ, contre-offre du livreur (façon inDrive).
alter table public.delivery_offers add column if not exists eta_minutes integer check (eta_minutes is null or (eta_minutes between 1 and 1440));
alter table public.delivery_offers add column if not exists counter_fee_gnf bigint check (counter_fee_gnf is null or (counter_fee_gnf between 1000 and 5000000));
alter table public.delivery_offers drop constraint if exists delivery_offers_status_check;
alter table public.delivery_offers add constraint delivery_offers_status_check check (status in ('pending', 'countered', 'accepted', 'declined', 'cancelled'));

create or replace function public.has_pending_offer(p_order uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.delivery_offers where order_id = p_order and courier_id = auth.uid() and status in ('pending', 'countered'))
$$;

drop function if exists public.broadcast_delivery(uuid, bigint);
create or replace function public.broadcast_delivery(p_order uuid, p_fee bigint, p_eta integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_cc text; v_city text; n int := 0; r record; v_hab int; v_eta text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform public.enforce_rate_limit('delivery_offers', 30, interval '1 hour');
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.seller_id <> auth.uid() then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.status <> 'confirmed' or o.courier_id is not null then raise exception 'bad_status' using errcode = 'P0001'; end if;
  if p_fee is null or p_fee < 1000 or p_fee > 5000000 then raise exception 'bad_fee' using errcode = '22023'; end if;
  if p_eta is not null and (p_eta < 1 or p_eta > 1440) then p_eta := null; end if;
  v_eta := case when p_eta is null then '' else ' · environ ' || p_eta || ' min' end;
  select country_code, lower(trim(coalesce(city, ''))) into v_cc, v_city from public.profiles where id = auth.uid();
  for r in
    select c.user_id from public.couriers c
    where c.active and c.verified and c.country_code is not distinct from v_cc
      and c.user_id <> auth.uid() and c.user_id <> o.buyer_id
      and (v_city = '' or lower(trim(coalesce(c.city, ''))) = v_city
           or not exists (select 1 from public.couriers z where z.active and z.verified and z.country_code is not distinct from v_cc
                          and lower(trim(coalesce(z.city, ''))) = v_city and z.user_id <> auth.uid() and z.user_id <> o.buyer_id))
    limit 300
  loop
    insert into public.delivery_offers (order_id, courier_id, fee_gnf, eta_minutes) values (p_order, r.user_id, p_fee, p_eta)
    on conflict (order_id, courier_id) do update set fee_gnf = excluded.fee_gnf, eta_minutes = excluded.eta_minutes, counter_fee_gnf = null, status = 'pending', created_at = now();
    v_hab := public.courier_deliveries_with(r.user_id, o.buyer_id);
    perform public.notify(r.user_id, 'new_request',
      case when v_hab > 0 then 'Course de votre client habituel' else 'Nouvelle course près de vous' end,
      p_fee || ' GNF' || v_eta || ' · vers ' || left(coalesce(o.delivery_address, ''), 50) || '. Acceptez ou proposez votre prix.',
      'order', p_order);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'courier_unavailable' using errcode = 'P0002'; end if;
  return n;
end $$;
revoke all on function public.broadcast_delivery(uuid, bigint, integer) from public, anon;
grant execute on function public.broadcast_delivery(uuid, bigint, integer) to authenticated;

-- Le livreur accepte le prix du vendeur (ou refuse). Le premier qui accepte prend la course.
create or replace function public.respond_offer(p_offer uuid, p_accept boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare f public.delivery_offers; o public.orders;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into f from public.delivery_offers where id = p_offer and courier_id = auth.uid();
  if f.id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into o from public.orders where id = f.order_id for update;
  if f.status not in ('pending', 'countered') or o.courier_id is not null or o.status <> 'confirmed' then
    update public.delivery_offers set status = 'cancelled' where id = p_offer and status in ('pending', 'countered');
    return 'taken';
  end if;
  if not p_accept then
    update public.delivery_offers set status = 'declined' where id = p_offer;
    return 'declined';
  end if;
  if not exists (select 1 from public.couriers where user_id = auth.uid() and verified and active) then raise exception 'courier_unavailable' using errcode = 'P0002'; end if;
  update public.delivery_offers set status = case when id = p_offer then 'accepted' else 'cancelled' end where order_id = o.id and status in ('pending', 'countered');
  update public.orders set courier_id = auth.uid(), delivery_fee_gnf = f.fee_gnf, status = 'shipping', updated_at = now() where id = o.id;
  perform public.notify(o.seller_id, 'request_update', 'Livreur trouvé', 'Un livreur a accepté votre course à ' || f.fee_gnf || ' GNF et arrive pour récupérer la commande.', 'order', o.id);
  perform public.notify(o.buyer_id, 'request_update', 'Commande en livraison', 'Un livreur apporte votre commande. Suivez-le en direct sur la carte.', 'order', o.id);
  return 'accepted';
end $$;

-- Le livreur propose son propre prix ; le vendeur décide.
create or replace function public.counter_offer(p_offer uuid, p_fee bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare f public.delivery_offers; o public.orders;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_fee is null or p_fee < 1000 or p_fee > 5000000 then raise exception 'bad_fee' using errcode = '22023'; end if;
  select * into f from public.delivery_offers where id = p_offer and courier_id = auth.uid();
  if f.id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into o from public.orders where id = f.order_id;
  if f.status not in ('pending', 'countered') or o.courier_id is not null or o.status <> 'confirmed' then return 'taken'; end if;
  update public.delivery_offers set status = 'countered', counter_fee_gnf = p_fee where id = p_offer;
  perform public.notify(o.seller_id, 'request_update', 'Un livreur propose son prix',
    'Un livreur propose ' || p_fee || ' GNF pour votre course (vous aviez mis ' || f.fee_gnf || ' GNF). Ouvrez la commande pour accepter.', 'order', o.id);
  return 'countered';
end $$;

-- Le vendeur accepte la contre-offre d'un livreur.
create or replace function public.accept_counter(p_offer uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare f public.delivery_offers; o public.orders;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into f from public.delivery_offers where id = p_offer;
  if f.id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into o from public.orders where id = f.order_id for update;
  if o.seller_id <> auth.uid() then raise exception 'forbidden' using errcode = '42501'; end if;
  if f.status <> 'countered' or o.courier_id is not null or o.status <> 'confirmed' then return 'taken'; end if;
  if not exists (select 1 from public.couriers where user_id = f.courier_id and verified and active) then raise exception 'courier_unavailable' using errcode = 'P0002'; end if;
  update public.delivery_offers set status = case when id = p_offer then 'accepted' else 'cancelled' end where order_id = o.id and status in ('pending', 'countered');
  update public.orders set courier_id = f.courier_id, delivery_fee_gnf = f.counter_fee_gnf, status = 'shipping', updated_at = now() where id = o.id;
  perform public.notify(f.courier_id, 'request_update', 'Votre prix est accepté', 'Le vendeur accepte ' || f.counter_fee_gnf || ' GNF. Allez récupérer la commande.', 'order', o.id);
  perform public.notify(o.buyer_id, 'request_update', 'Commande en livraison', 'Un livreur apporte votre commande. Suivez-le en direct sur la carte.', 'order', o.id);
  return 'accepted';
end $$;
revoke all on function public.counter_offer(uuid, bigint), public.accept_counter(uuid) from public, anon;
grant execute on function public.counter_offer(uuid, bigint), public.accept_counter(uuid) to authenticated;

-- Offres du livreur : en cours + déjà prises (24 h), avec départ, arrivée, temps et « client habituel ».
drop function if exists public.my_delivery_offers();
create or replace function public.my_delivery_offers()
returns table (id uuid, order_id uuid, fee_gnf bigint, counter_fee_gnf bigint, status text, created_at timestamptz,
               address text, pickup text, eta_minutes integer, habitual integer)
language sql stable security definer set search_path = '' as $$
  select f.id, f.order_id, f.fee_gnf, f.counter_fee_gnf, f.status, f.created_at,
         case when f.status in ('pending', 'countered') then o.delivery_address else null end,
         nullif(concat_ws(', ', nullif(trim(coalesce(p.district, '')), ''), nullif(trim(coalesce(p.city, '')), '')), ''),
         f.eta_minutes,
         public.courier_deliveries_with(f.courier_id, o.buyer_id)
  from public.delivery_offers f
  join public.orders o on o.id = f.order_id
  left join public.profiles p on p.id = o.seller_id
  where f.courier_id = auth.uid()
    and (f.status in ('pending', 'countered') or (f.status = 'cancelled' and f.created_at > now() - interval '24 hours'))
  order by (f.status in ('pending', 'countered')) desc, f.created_at desc
  limit 50
$$;
revoke all on function public.my_delivery_offers() from public, anon;
grant execute on function public.my_delivery_offers() to authenticated;
