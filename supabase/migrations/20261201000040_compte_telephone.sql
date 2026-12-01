-- Comptes au numéro de téléphone (sans e-mail) : un numéro = un seul compte.
-- Les adresses e-mail jetables ou fausses sont refusées à l'inscription.
alter table public.profiles add column if not exists phone text;
create unique index if not exists profiles_phone_uniq on public.profiles (phone) where phone is not null;
-- Le numéro n'est pas lisible par les autres utilisateurs (pas de droit de lecture sur cette colonne).

create table if not exists public.signup_attempts (ip text not null, created_at timestamptz not null default now());
create index if not exists signup_attempts_idx on public.signup_attempts (ip, created_at);
alter table public.signup_attempts enable row level security;
revoke all on public.signup_attempts from anon, authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, phone_verified, phone)
  values (new.id,
          nullif(left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120), ''),
          new.phone_confirmed_at is not null,
          case when lower(coalesce(new.email, '')) like '%@tel.bitiki.app' then nullif(new.raw_user_meta_data ->> 'phone', '') end)
  on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- Jeton déposé par la fonction signup-phone juste avant la création du compte.
create table if not exists public.phone_signup_tokens (email text primary key, created_at timestamptz not null default now());
alter table public.phone_signup_tokens enable row level security;
revoke all on public.phone_signup_tokens from anon, authenticated;

-- Contrôle des e-mails à l'inscription : adresses jetables, faux domaines, et domaine réservé aux comptes téléphone.
create or replace function public.auto_confirm_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_domain text := lower(split_part(coalesce(new.email, ''), '@', 2));
begin
  if new.email is not null then
    if v_domain = 'tel.bitiki.app' then
      delete from public.phone_signup_tokens where email = lower(new.email) and created_at > now() - interval '5 minutes';
      if not found then raise exception 'reserved_email_domain' using errcode = '22023'; end if;
    elsif v_domain !~ '^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'
       or v_domain in ('example.com', 'example.org', 'test.com', 'test.fr', 'email.com', 'mail.test', 'fake.com', 'abc.com', 'gmail.fr', 'gmail.co', 'gmial.com', 'gmai.com', 'gamil.com', 'yahoo.co', 'hotmial.com',
                       'mailinator.com', 'yopmail.com', 'yopmail.fr', 'yopmail.net', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', 'grr.la', '10minutemail.com', '10minutemail.net',
                       'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmailo.com', 'tempail.com', 'trashmail.com', 'getnada.com', 'nada.email', 'dispostable.com', 'maildrop.cc',
                       'fakeinbox.com', 'throwawaymail.com', 'mintemail.com', 'emailondeck.com', 'mohmal.com', 'burnermail.io', 'moakt.com', 'mail.tm', 'mailnesia.com', 'spamgourmet.com',
                       'discard.email', 'mytemp.email', 'emailfake.com', 'armyspy.com', 'cuvox.de', 'dayrep.com', 'einrot.com', 'fleckens.hu', 'gustr.com', 'jourrapide.com', 'rhyta.com',
                       'superrito.com', 'teleworm.us', 'mailcatch.com', 'mvrht.com', 'tmail.ws', 'tmpmail.org', 'tmpmail.net', 'inboxkitten.com', 'mailpoof.com', 'emailtemporanea.net') then
      raise exception 'invalid_email' using errcode = '22023';
    end if;
    if new.email_confirmed_at is null then new.email_confirmed_at := now(); end if;
  end if;
  return new;
end $$;
