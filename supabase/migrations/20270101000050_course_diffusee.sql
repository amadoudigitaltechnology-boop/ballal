-- Course diffusée : le vendeur fixe UN prix, tous les livreurs vérifiés de sa zone reçoivent la course.
-- Le premier qui accepte la prend (respond_offer) ; pour les autres, elle apparaît « déjà prise ».
-- Les livreurs qui ont déjà livré ce client sont signalés « client habituel ».

create or replace function public.courier_deliveries_with(p_courier uuid, p_buyer uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.orders
  where courier_id = p_courier and buyer_id = p_buyer and courier_delivered_at is not null
$$;
revoke all on function public.courier_deliveries_with(uuid, uuid) from public, anon, authenticated;

create or replace function public.broadcast_delivery(p_order uuid, p_fee bigint)
returns integer language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_cc text; v_city text; n int := 0; r record; v_hab int;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform public.enforce_rate_limit('delivery_offers', 30, interval '1 hour');
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.seller_id <> auth.uid() then raise exception 'forbidden' using errcode = '42501'; end if;
  if o.status <> 'confirmed' or o.courier_id is not null then raise exception 'bad_status' using errcode = 'P0001'; end if;
  if p_fee is null or p_fee < 1000 or p_fee > 5000000 then raise exception 'bad_fee' using errcode = '22023'; end if;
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
    insert into public.delivery_offers (order_id, courier_id, fee_gnf) values (p_order, r.user_id, p_fee)
    on conflict (order_id, courier_id) do update set fee_gnf = excluded.fee_gnf, status = 'pending', created_at = now();
    v_hab := public.courier_deliveries_with(r.user_id, o.buyer_id);
    perform public.notify(r.user_id, 'new_request',
      case when v_hab > 0 then 'Course de votre client habituel' else 'Nouvelle course près de vous' end,
      'Course à ' || p_fee || ' GNF : ' || left(coalesce(o.delivery_address, ''), 60) || '. Si le prix vous convient, acceptez vite : le premier qui accepte la prend.',
      'order', p_order);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'courier_unavailable' using errcode = 'P0002'; end if;
  return n;
end $$;
revoke all on function public.broadcast_delivery(uuid, bigint) from public, anon;
grant execute on function public.broadcast_delivery(uuid, bigint) to authenticated;

-- Offres du livreur connecté : en attente + déjà prises (24 h), avec « client habituel ».
create or replace function public.my_delivery_offers()
returns table (id uuid, order_id uuid, fee_gnf bigint, status text, created_at timestamptz, address text, habitual integer)
language sql stable security definer set search_path = '' as $$
  select f.id, f.order_id, f.fee_gnf, f.status, f.created_at,
         case when f.status = 'pending' then o.delivery_address else null end,
         public.courier_deliveries_with(f.courier_id, o.buyer_id)
  from public.delivery_offers f join public.orders o on o.id = f.order_id
  where f.courier_id = auth.uid()
    and (f.status = 'pending' or (f.status = 'cancelled' and f.created_at > now() - interval '24 hours'))
  order by (f.status = 'pending') desc, f.created_at desc
  limit 50
$$;
revoke all on function public.my_delivery_offers() from public, anon;
grant execute on function public.my_delivery_offers() to authenticated;

-- Le client voit combien de fois ce livreur l'a déjà livré.
create or replace function public.my_courier_history(p_courier uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select public.courier_deliveries_with(p_courier, auth.uid())
$$;
revoke all on function public.my_courier_history(uuid) from public, anon;
grant execute on function public.my_courier_history(uuid) to authenticated;
