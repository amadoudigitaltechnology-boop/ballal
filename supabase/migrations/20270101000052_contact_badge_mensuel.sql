-- 1) Formulaire « Contacter Bitiki » (et « Devenir vendeur ») : message gardé en base, admins prévenus.
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  subject text not null check (char_length(subject) between 2 and 80),
  full_name text not null check (char_length(full_name) between 2 and 80),
  phone text check (phone is null or char_length(phone) <= 30),
  email text check (email is null or char_length(email) <= 120),
  message text not null check (char_length(message) between 5 and 2000),
  status text not null default 'new' check (status in ('new', 'done')),
  created_at timestamptz not null default now()
);
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
grant select, update (status) on public.contact_messages to authenticated;
drop policy if exists contact_admin_read on public.contact_messages;
create policy contact_admin_read on public.contact_messages for select to authenticated using (public.is_admin() or user_id = (select auth.uid()));
drop policy if exists contact_admin_update on public.contact_messages;
create policy contact_admin_update on public.contact_messages for update to authenticated using (public.is_admin());

create or replace function public.send_contact(p_subject text, p_name text, p_phone text, p_email text, p_message text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; a record;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform public.enforce_rate_limit('contact_messages', 5, interval '1 hour');
  insert into public.contact_messages (user_id, subject, full_name, phone, email, message)
  values (auth.uid(), left(trim(p_subject), 80), left(trim(p_name), 80), nullif(left(trim(coalesce(p_phone, '')), 30), ''),
          nullif(left(trim(coalesce(p_email, '')), 120), ''), left(trim(p_message), 2000))
  returning id into v_id;
  for a in select distinct user_id from public.user_roles where role in ('admin', 'super_admin') loop
    perform public.notify(a.user_id, 'account', 'Nouveau message : ' || left(trim(p_subject), 40),
      left(trim(p_name), 40) || ' : ' || left(trim(p_message), 90), 'contact', v_id);
  end loop;
  return v_id;
end $$;
revoke all on function public.send_contact(text, text, text, text, text) from public, anon;
grant execute on function public.send_contact(text, text, text, text, text) to authenticated;

-- 2) Badge vérifié mensuel : identité vérifiée une fois, puis renouvellement chaque mois (même prix).
alter table public.profiles add column if not exists badge_until timestamptz;
grant select (badge_until) on public.profiles to authenticated;

-- Les comptes déjà vérifiés gardent leur badge 30 jours avant le premier renouvellement.
update public.profiles p set badge_until = now() + interval '30 days'
where p.badge_until is null and (
  exists (select 1 from public.professional_profiles pp where pp.user_id = p.id and pp.identity_verified)
  or exists (select 1 from public.couriers c where c.user_id = p.id and c.verified));

-- Toute vérification approuvée (paiement ou admin) donne 30 jours de badge.
create or replace function public.badge_on_approve() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and (old.status is distinct from 'approved') then
    update public.profiles set badge_until = greatest(coalesce(badge_until, now()), now()) + interval '30 days' where id = new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists badge_on_approve on public.verification_documents;
create trigger badge_on_approve after update of status on public.verification_documents for each row execute function public.badge_on_approve();
revoke all on function public.badge_on_approve() from public, anon, authenticated;

alter table public.payments drop constraint if exists payments_purpose_check;
alter table public.payments add constraint payments_purpose_check check (purpose in ('verification', 'boost', 'listing_boost', 'badge_renewal'));

create or replace function public.payment_mark_success(p_payment uuid, p_tx text, p_paid integer, p_method text)
returns void language plpgsql security definer set search_path = '' as $function$
declare v public.payments; v_due int; d public.verification_documents; v_until timestamptz;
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
              'Votre badge vérifié est actif pour 30 jours. Votre profil est maintenant recommandé en priorité aux clients.',
              'verification_document', d.id);
    end if;
  elsif v.purpose = 'badge_renewal' then
    update public.profiles set badge_until = greatest(coalesce(badge_until, now()), now()) + interval '30 days'
     where id = v.user_id returning badge_until into v_until;
    update public.professional_profiles set identity_verified = true where user_id = v.user_id;
    update public.couriers set verified = true where user_id = v.user_id;
    insert into public.notifications (user_id, type, title, body, entity_type)
    values (v.user_id, 'account', 'Badge renouvelé',
            'Votre badge vérifié est actif jusqu’au ' || to_char(v_until, 'DD/MM/YYYY') || '.', 'verification');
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
end $function$;

-- Rappels : 3 jours avant, le jour même ; à l'expiration le badge est retiré.
create or replace function public.badge_reminders() returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id, badge_until from public.profiles
           where badge_until is not null and badge_until::date = (now() + interval '3 days')::date loop
    perform public.notify(r.id, 'account', 'Votre badge expire dans 3 jours',
      'Renouvelez votre badge vérifié pour rester recommandé en priorité aux clients.', 'verification', null);
  end loop;
  for r in select id from public.profiles where badge_until is not null and badge_until::date = now()::date loop
    perform public.notify(r.id, 'account', 'Votre badge expire aujourd’hui',
      'Renouvelez votre badge vérifié aujourd’hui pour ne pas le perdre.', 'verification', null);
  end loop;
  for r in select id from public.profiles where badge_until is not null and badge_until < now() loop
    update public.professional_profiles set identity_verified = false where user_id = r.id and identity_verified;
    update public.couriers set verified = false where user_id = r.id and verified;
    update public.profiles set badge_until = null where id = r.id;
    perform public.notify(r.id, 'account', 'Votre badge a expiré',
      'Votre badge vérifié n’est plus affiché. Renouvelez-le pour le retrouver tout de suite.', 'verification', null);
  end loop;
end $$;
revoke all on function public.badge_reminders() from public, anon, authenticated;
select cron.unschedule('bitiki_badge_reminders') where exists (select 1 from cron.job where jobname = 'bitiki_badge_reminders');
select cron.schedule('bitiki_badge_reminders', '7 9 * * *', 'select public.badge_reminders()');
