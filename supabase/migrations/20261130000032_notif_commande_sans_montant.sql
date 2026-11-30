-- Notification de nouvelle commande : sans montant en GNF (chacun voit les prix dans sa devise dans l'application).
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
    insert into _cart values (v_listing.id, v_listing.seller_id, v_listing.title, v_listing.photos[1], v_listing.price_gnf, v_qty);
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
