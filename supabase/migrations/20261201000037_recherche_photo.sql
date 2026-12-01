-- Recherche par photo : articles choisis par l'IA, dans l'ordre de ressemblance.
create or replace function public.market_by_ids(p_ids uuid[])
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
    from unnest(p_ids[1:60]) with ordinality as x(lid, pos)
    join public.listings l on l.id = x.lid
    join public.profiles p on p.id = l.seller_id
    left join public.professional_profiles pp on pp.user_id = l.seller_id
   where auth.uid() is not null
     and l.status = 'active' and p.status = 'active'
     and not public.is_blocked_between(auth.uid(), l.seller_id)
   order by x.pos
$fn$;
revoke execute on function public.market_by_ids(uuid[]) from public, anon;
grant execute on function public.market_by_ids(uuid[]) to authenticated;
