-- 1. Badge vérifié : la photo de pièce d'identité est facultative ; la demande sans photo était refusée par la règle d'accès.
drop policy if exists verif_insert on public.verification_documents;
create policy verif_insert on public.verification_documents for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and reviewed_by is null
    and (storage_path is null or split_part(storage_path, '/', 1) = (select auth.uid())::text)
  );

-- 2. Photo de couverture du profil.
alter table public.profiles add column if not exists cover_path text;
alter table public.profiles drop constraint if exists profiles_cover_path_check;
alter table public.profiles add constraint profiles_cover_path_check
  check (cover_path is null or (char_length(cover_path) <= 300 and split_part(cover_path, '/', 1) = id::text));
grant update (cover_path) on public.profiles to authenticated;

-- 3. Devises proposées à l'utilisateur (GNF pour 1 unité). Réglables par l'admin.
insert into public.app_settings (key, value, is_public) values
  ('currency_rates', '{"USD": 8800, "EUR": 9860, "GNF": 1, "XOF": 15.03, "XAF": 15.03}'::jsonb, true)
on conflict (key) do update set value = excluded.value, is_public = true;

create or replace function public.admin_set_setting(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_key not in ('verification_fee_gnf', 'payment_numbers', 'boost_plans', 'gnf_per_usd', 'listing_boost_pricing', 'currency_rates') then
    raise exception 'unknown_setting' using errcode = '22023';
  end if;
  if p_key = 'gnf_per_usd' and (jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric not between 1000 and 100000) then
    raise exception 'bad_rate' using errcode = '22023';
  end if;
  if p_key = 'currency_rates' and jsonb_typeof(p_value) <> 'object' then
    raise exception 'bad_rate' using errcode = '22023';
  end if;
  update public.app_settings set value = coalesce(p_value, 'null'::jsonb), updated_at = now() where key = p_key;
  if p_key = 'gnf_per_usd' then
    update public.app_settings set value = jsonb_set(value, '{USD}', p_value), updated_at = now() where key = 'currency_rates';
  end if;
  perform public.log_audit('settings.update', 'app_setting', null, jsonb_build_object('key', p_key, 'value', p_value));
end $$;
