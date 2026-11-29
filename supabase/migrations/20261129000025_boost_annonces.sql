-- BALLAL — Boost des annonces du Marketplace : l'article passe en tête, avec la mention « Sponsorisé ».
-- Le vendeur paie (GeniusPay) depuis sa page d'annonce ; prix dans app_settings.listing_boost_plans.

alter table public.listings add column if not exists featured_until timestamptz;

alter table public.payments add column if not exists listing_id uuid references public.listings(id) on delete set null;
alter table public.payments drop constraint if exists payments_purpose_check;
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.payments'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%purpose%'
  loop execute format('alter table public.payments drop constraint %I', c); end loop;
end $$;
alter table public.payments add constraint payments_purpose_check check (purpose in ('verification', 'boost', 'listing_boost'));

insert into public.app_settings (key, value, is_public) values
  ('listing_boost_plans', '[{"days":3,"price_gnf":10000},{"days":7,"price_gnf":20000},{"days":30,"price_gnf":60000}]'::jsonb, true)
on conflict (key) do nothing;

-- Le vendeur ne peut pas s'offrir le boost lui-même : seule la validation d'un paiement le pose.
create or replace function public.listing_before_write()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare p text;
begin
  if tg_op = 'INSERT' then
    perform public.enforce_rate_limit('listings', 20, interval '1 day');
    new.views := 0;
    new.created_at := now();
    new.featured_until := null;
  else
    new.seller_id := old.seller_id;
    new.created_at := old.created_at;
    -- Le boost n'est posé que par la validation d'un paiement (clé service) ou par l'admin.
    if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role' and not public.is_admin() then
      new.featured_until := old.featured_until;
    end if;
    if not public.is_admin() then
      new.views := old.views;
      if old.status = 'removed' then new.status := 'removed'; end if;
      if new.status = 'removed' and old.status <> 'removed' then new.status := old.status; end if;
    end if;
  end if;
  new.title := btrim(new.title);
  new.updated_at := now();
  foreach p in array new.photos loop
    if p is null or char_length(p) > 300 or p not like new.seller_id::text || '/%' then
      raise exception 'invalid_photo_path' using errcode = '22023';
    end if;
  end loop;
  return new;
end $fn$;

-- Fil du Marketplace : annonces boostées en premier, avec l'indicateur « featured ».
drop function if exists public.market_feed(text, text, uuid, int, int, uuid);
create function public.market_feed(p_category text default null, p_query text default null, p_seller uuid default null,
                                   p_limit int default 30, p_offset int default 0, p_id uuid default null)
returns table(id uuid, seller_id uuid, seller_name text, seller_avatar text, title text, description text, price_gnf bigint,
              category text, condition text, location_name text, photos text[], status text, views integer,
              created_at timestamptz, featured boolean)
language sql stable security definer set search_path = '' as $fn$
  select l.id, l.seller_id,
         coalesce(nullif(pp.display_name, ''), p.full_name, 'Vendeur'),
         coalesce(pp.logo_path, p.avatar_path),
         l.title, l.description, l.price_gnf, l.category, l.condition, l.location_name, l.photos,
         l.status, l.views, l.created_at,
         coalesce(l.featured_until > now(), false)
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

create or replace function public.payment_mark_success(p_payment uuid, p_tx text, p_paid int, p_method text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.payments; v_due int; d public.verification_documents;
begin
  select * into v from public.payments where id = p_payment for update;
  if v.id is null or v.status = 'success' then return; end if;
  v_due := coalesce(v.amount_charged, v.amount_gnf);
  if p_paid is not null and p_paid < v_due then
    perform public.security_flag('payment_underpaid', jsonb_build_object('payment', p_payment, 'paid', p_paid, 'expected', v_due, 'currency', v.currency));
    update public.payments set status = 'failed', paid_amount = p_paid, updated_at = now() where id = p_payment;
    return;
  end if;
  update public.payments
     set status = 'success', provider_tx_id = coalesce(p_tx, provider_tx_id), paid_amount = coalesce(p_paid, v_due),
         payment_method = p_method, paid_at = now(), updated_at = now()
   where id = p_payment;
  if v.purpose = 'verification' and v.verification_id is not null then
    update public.verification_documents
       set payment_reference = upper(v.provider) || '-' || coalesce(p_tx, p_payment::text), payment_method = v.provider,
           amount_gnf = v.amount_gnf, status = 'approved', reviewed_at = now(), rejection_reason = null
     where id = v.verification_id and user_id = v.user_id
    returning * into d;
    if d.id is not null then
      update public.professional_profiles
         set identity_verified = true,
             company_verified = company_verified or d.doc_type <> 'identity'
       where user_id = v.user_id;
      insert into public.notifications (user_id, type, title, body, entity_type, entity_id)
      values (v.user_id, 'account', 'Profil vérifié',
              'Votre badge vérifié est actif. Votre profil est maintenant recommandé en priorité aux clients.',
              'verification_document', d.id);
    end if;
  elsif v.purpose = 'listing_boost' and v.listing_id is not null and v.boost_days is not null then
    update public.listings
       set featured_until = greatest(coalesce(featured_until, now()), now()) + make_interval(days => v.boost_days)
     where id = v.listing_id and seller_id = v.user_id;
    insert into public.notifications (user_id, type, title, body, entity_type, entity_id)
    values (v.user_id, 'account', 'Votre annonce est boostée',
            'Votre article apparaît en tête du Marketplace pendant ' || v.boost_days || ' jours.', 'listing', v.listing_id);
  elsif v.purpose = 'boost' and v.boost_days is not null then
    update public.professional_profiles
       set featured_until = greatest(coalesce(featured_until, now()), now()) + make_interval(days => v.boost_days)
     where user_id = v.user_id;
    insert into public.notifications (user_id, type, title, body, entity_type)
    values (v.user_id, 'account', 'Votre profil est sponsorisé',
            'Votre profil apparaît en tête des résultats pendant ' || v.boost_days || ' jours.', 'professional');
  end if;
  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (v.user_id, 'payment_success', 'payment', p_payment,
          jsonb_build_object('purpose', v.purpose, 'provider', v.provider, 'amount', v_due, 'currency', v.currency,
                             'days', v.boost_days, 'tx', p_tx, 'method', p_method));
end $$;
revoke execute on function public.payment_mark_success(uuid, text, int, text) from public, anon, authenticated;
grant execute on function public.payment_mark_success(uuid, text, int, text) to service_role;

