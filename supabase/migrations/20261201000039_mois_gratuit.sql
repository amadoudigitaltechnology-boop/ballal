-- Mois gratuit pour vendeurs et livreurs : 30 jours pour tout utiliser sans badge, puis 7 jours de grâce.
-- Après ces 37 jours, sans vérification payée : plus de nouvelles annonces ni de commandes chez ce vendeur,
-- et plus de courses pour ce livreur. Les acheteurs ne sont jamais bloqués.
-- Rappels : tous les 3 jours pendant le mois, puis chaque jour pendant la semaine de grâce, puis chaque semaine.
alter table public.profiles add column if not exists trial_until timestamptz;
update public.profiles set trial_until = greatest(created_at, now()) + interval '30 days' where trial_until is null;
alter table public.profiles alter column trial_until set default (now() + interval '30 days');
grant select (trial_until) on public.profiles to authenticated;

-- Le compte peut-il encore vendre / livrer ? (vérifié, ou encore dans le mois gratuit + 7 jours)
create or replace function public.seller_eligible(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select pp.identity_verified or pp.company_verified from public.professional_profiles pp where pp.user_id = p_user), false)
      or coalesce((select now() < p.trial_until + interval '7 days' from public.profiles p where p.id = p_user), true)
$$;
create or replace function public.courier_eligible(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select c.verified from public.couriers c where c.user_id = p_user), false)
      or coalesce((select now() < p.trial_until + interval '7 days' from public.profiles p where p.id = p_user), true)
$$;
grant execute on function public.seller_eligible(uuid), public.courier_eligible(uuid) to authenticated;

-- Annonces : plus de nouvelle publication après la période gratuite sans vérification.
create or replace function public.listing_requires_verification() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.seller_eligible(new.seller_id) then raise exception 'verification_required' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists listing_requires_verification on public.listings;
create trigger listing_requires_verification before insert on public.listings for each row execute function public.listing_requires_verification();

-- Commandes : un vendeur non vérifié après la période gratuite ne reçoit plus de commandes.
create or replace function public.order_requires_verification() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.seller_eligible(new.seller_id) then raise exception 'seller_not_verified' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists order_requires_verification on public.orders;
create trigger order_requires_verification before insert on public.orders for each row execute function public.order_requires_verification();

-- Livreurs : visibles et éligibles s'ils sont vérifiés ou encore dans leur période gratuite.
drop policy if exists couriers_read on public.couriers;
create policy couriers_read on public.couriers for select to authenticated using ((active and public.courier_eligible(user_id)) or user_id = (select auth.uid()));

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
    if not exists (select 1 from public.couriers c where c.user_id = p_couriers[i] and c.active and public.courier_eligible(c.user_id) and c.country_code is not distinct from v_cc) then continue; end if;
    insert into public.delivery_offers (order_id, courier_id, fee_gnf) values (p_order, p_couriers[i], p_fees[i])
    on conflict (order_id, courier_id) do update set fee_gnf = excluded.fee_gnf, status = 'pending', created_at = now();
    perform public.notify(p_couriers[i], 'new_request', 'Nouvelle course proposée',
      'Course de livraison proposée à ' || p_fees[i] || ' GNF : ' || left(o.delivery_address, 60) || '. Le premier qui accepte la prend.', 'order', p_order);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'courier_unavailable' using errcode = 'P0002'; end if;
  return n;
end $$;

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
  if not exists (select 1 from public.couriers where user_id = auth.uid() and active) or not public.courier_eligible(auth.uid()) then
    raise exception 'verification_required' using errcode = 'P0001';
  end if;
  update public.delivery_offers set status = case when id = p_offer then 'accepted' else 'cancelled' end where order_id = o.id and status = 'pending';
  update public.orders set courier_id = auth.uid(), delivery_fee_gnf = f.fee_gnf, status = 'shipping', updated_at = now() where id = o.id;
  perform public.notify(o.seller_id, 'request_update', 'Livreur trouvé', 'Un livreur a accepté votre course et arrive pour récupérer la commande.', 'order', o.id);
  perform public.notify(o.buyer_id, 'request_update', 'Commande en livraison', 'Un livreur apporte votre commande. Suivez-le en direct sur la carte.', 'order', o.id);
  return 'accepted';
end $$;

-- Rappels de vérification (vendeurs et livreurs non vérifiés), une fois par jour à 10 h.
create or replace function public.send_trial_reminders() returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0; v_days int; v_title text; v_body text; v_deadline timestamptz;
begin
  for r in
    select p.id, p.trial_until, p.created_at,
           exists (select 1 from public.couriers c where c.user_id = p.id) as is_courier
      from public.profiles p
     where p.status = 'active' and p.trial_until is not null
       and (
         (exists (select 1 from public.professional_profiles pp where pp.user_id = p.id) and not public.seller_eligible_verified(p.id))
         or (exists (select 1 from public.couriers c where c.user_id = p.id and not c.verified))
       )
  loop
    v_deadline := r.trial_until + interval '7 days';
    v_days := ceil(extract(epoch from (v_deadline - now())) / 86400)::int;
    if now() < r.trial_until then
      -- Pendant le mois gratuit : un rappel tous les 3 jours.
      if (current_date - r.created_at::date) % 3 <> 0 then continue; end if;
      v_title := 'Votre mois gratuit';
      v_body := 'Vérification obligatoire avant le ' || to_char(v_deadline, 'DD/MM/YYYY') || ' (encore ' || v_days || ' jours). Obtenez votre badge pour continuer à ' || case when r.is_courier then 'recevoir des courses.' else 'vendre.' end;
    elsif now() < v_deadline then
      -- Semaine de grâce : un rappel par jour.
      v_title := 'Plus que ' || v_days || ' jour' || case when v_days > 1 then 's' else '' end;
      v_body := 'Votre période gratuite est terminée. Faites-vous vérifier avant le ' || to_char(v_deadline, 'DD/MM/YYYY') || ', sinon votre compte ne pourra plus ' || case when r.is_courier then 'prendre de courses.' else 'publier ni recevoir de commandes.' end;
    else
      -- Compte limité : un rappel par semaine.
      if extract(dow from now()) <> 1 then continue; end if;
      v_title := 'Compte limité';
      v_body := 'Faites-vous vérifier pour ' || case when r.is_courier then 'recevoir à nouveau des courses.' else 'publier et recevoir à nouveau des commandes.' end;
    end if;
    perform public.notify(r.id, 'account', v_title, v_body, case when r.is_courier then 'courier' else 'verification' end, null);
    n := n + 1;
  end loop;
  return n;
end $$;
create or replace function public.seller_eligible_verified(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select pp.identity_verified or pp.company_verified from public.professional_profiles pp where pp.user_id = p_user), false)
$$;
revoke all on function public.send_trial_reminders(), public.seller_eligible_verified(uuid), public.listing_requires_verification(), public.order_requires_verification() from public, anon, authenticated;
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('ballal-verification-reminders') where exists (select 1 from cron.job where jobname = 'ballal-verification-reminders');
  perform cron.unschedule('bitiki-trial-reminders') where exists (select 1 from cron.job where jobname = 'bitiki-trial-reminders');
  perform cron.schedule('bitiki-trial-reminders', '0 10 * * *', 'select public.send_trial_reminders()');
exception when others then
  raise notice 'pg_cron indisponible ici (base de test) : rappels non planifiés';
end $$;
