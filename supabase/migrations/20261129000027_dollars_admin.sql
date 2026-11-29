-- Bitiki : affichage en dollars US (montants stockés en GNF), tarifs en dollars ronds, tableau de bord admin.

-- 1 USD = 8 800 GNF (réglable par l'admin). Tarifs arrondis au dollar.
insert into public.app_settings (key, value, is_public) values ('gnf_per_usd', '8800'::jsonb, true)
on conflict (key) do update set value = excluded.value, is_public = true;

update public.app_settings set value = '{"daily_gnf": 8800, "min_gnf": 26400, "max_gnf": 880000, "budgets": [26400, 44000, 61600, 132000, 264000]}'::jsonb
 where key = 'listing_boost_pricing';                                  -- 1 $/jour · 3, 5, 7, 15, 30 $
update public.app_settings set value = '[{"days": 3, "price_gnf": 26400}, {"days": 7, "price_gnf": 52800}, {"days": 30, "price_gnf": 176000}]'::jsonb
 where key = 'boost_plans';                                            -- 3 $, 6 $, 20 $
update public.app_settings set value = '52800'::jsonb where key = 'verification_fee_gnf'; -- 6 $
update public.app_settings set value = '15.45'::jsonb where key = 'gnf_per_xof';          -- cours BCRG

-- Tableau de bord de l'administrateur : utilisateurs, ventes, boosts, vérifications, recommandations.
create or replace function public.admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'users_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'users_today', (select count(*) from public.profiles where created_at > date_trunc('day', now())),
    'clients', (select count(distinct user_id) from public.user_roles where role = 'client'),
    'sellers', (select count(distinct user_id) from public.user_roles where role = 'professional'),
    'pros_published', (select count(*) from public.professional_profiles where is_published),
    'verified', (select count(*) from public.professional_profiles where identity_verified or company_verified),
    'listings_active', (select count(*) from public.listings where status = 'active'),
    'listings_boosted', (select count(*) from public.listings where featured_until > now()),
    'pros_sponsored', (select count(*) from public.professional_profiles where featured_until > now()),
    'orders', (select count(*) from public.orders),
    'orders_pending', (select count(*) from public.orders where status in ('pending', 'confirmed', 'shipping')),
    'orders_delivered', (select count(*) from public.orders where status = 'delivered'),
    'orders_cancelled', (select count(*) from public.orders where status = 'cancelled'),
    'sales_gnf', (select coalesce(sum(total_gnf), 0) from public.orders where status = 'delivered'),
    'income_gnf', (select coalesce(sum(amount_gnf), 0) from public.payments where status = 'success'),
    'income_month_gnf', (select coalesce(sum(amount_gnf), 0) from public.payments where status = 'success' and paid_at > date_trunc('month', now())),
    'payments_ok', (select count(*) from public.payments where status = 'success'),
    'recommendations_7d', (select count(*) from public.recommendation_events where created_at > now() - interval '7 days'),
    'countries', coalesce((
      select jsonb_agg(jsonb_build_object('code', country_code, 'n', n) order by n desc)
        from (select coalesce(country_code, '?') country_code, count(*) n from public.profiles group by 1 order by 2 desc limit 8) c), '[]'::jsonb),
    'top_sellers', coalesce((
      select jsonb_agg(t order by (t ->> 'sales')::bigint desc)
        from (select jsonb_build_object('id', p.id, 'name', p.full_name,
                       'orders', count(o.id), 'sales', coalesce(sum(o.total_gnf) filter (where o.status = 'delivered'), 0)) t
                from public.orders o join public.profiles p on p.id = o.seller_id
               group by p.id, p.full_name
               order by coalesce(sum(o.total_gnf) filter (where o.status = 'delivered'), 0) desc, count(o.id) desc
               limit 10) s), '[]'::jsonb),
    'recent_users', coalesce((
      select jsonb_agg(u order by (u ->> 'created_at') desc)
        from (select jsonb_build_object('id', p.id, 'name', p.full_name, 'country', p.country_code, 'city', p.city,
                       'district', p.district, 'created_at', p.created_at,
                       'pro', exists (select 1 from public.user_roles r where r.user_id = p.id and r.role = 'professional'),
                       'verified', coalesce(pp.identity_verified or pp.company_verified, false)) u
                from public.profiles p left join public.professional_profiles pp on pp.user_id = p.id
               order by p.created_at desc limit 30) s), '[]'::jsonb),
    'recent_payments', coalesce((
      select jsonb_agg(x order by (x ->> 'created_at') desc)
        from (select jsonb_build_object('id', y.id, 'name', p.full_name, 'purpose', y.purpose, 'status', y.status,
                       'amount_gnf', y.amount_gnf, 'created_at', y.created_at) x
                from public.payments y left join public.profiles p on p.id = y.user_id
               order by y.created_at desc limit 20) s), '[]'::jsonb)
  );
end $$;

revoke all on function public.admin_dashboard() from public, anon;
grant execute on function public.admin_dashboard() to authenticated;

-- L'admin peut aussi régler le taux du dollar et le tarif du boost d'annonce.
create or replace function public.admin_set_setting(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_key not in ('verification_fee_gnf', 'payment_numbers', 'boost_plans', 'gnf_per_usd', 'listing_boost_pricing') then
    raise exception 'unknown_setting' using errcode = '22023';
  end if;
  if p_key = 'gnf_per_usd' and (jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric not between 1000 and 100000) then
    raise exception 'bad_rate' using errcode = '22023';
  end if;
  update public.app_settings set value = coalesce(p_value, 'null'::jsonb), updated_at = now() where key = p_key;
  perform public.log_audit('settings.update', 'app_setting', null, jsonb_build_object('key', p_key, 'value', p_value));
end $$;
