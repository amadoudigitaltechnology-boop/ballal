-- Bitiki lot 3 : alertes de baisse de prix (favoris) et questions publiques sous les articles.

-- Alerte : quand un vendeur baisse son prix, chaque personne qui a l'article en favori est notifiée (une fois par jour au plus).
create or replace function public.listing_price_drop()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'active' and new.price_gnf < old.price_gnf then
    insert into public.notifications (user_id, type, title, body, entity_type, entity_id)
    select f.user_id, 'product', 'Le prix a baissé',
           left(new.title, 60) || ' : -' || round(100 - new.price_gnf * 100.0 / old.price_gnf) || ' %. Ne le ratez pas !', 'listing', new.id
      from public.favorite_listings f
      left join public.user_preferences up on up.user_id = f.user_id
     where f.listing_id = new.id and f.user_id <> new.seller_id and coalesce(up.notify_product, true)
       and not exists (select 1 from public.notifications n where n.user_id = f.user_id and n.entity_id = new.id
                        and n.title = 'Le prix a baissé' and n.created_at > now() - interval '1 day');
  end if;
  return new;
end $$;
drop trigger if exists listing_price_drop on public.listings;
create trigger listing_price_drop after update of price_gnf on public.listings for each row execute function public.listing_price_drop();

-- Questions publiques : tout le monde les voit, le vendeur y répond.
create table if not exists public.listing_questions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  question text not null check (char_length(question) between 3 and 400),
  answer text check (answer is null or char_length(answer) <= 600),
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists listing_questions_listing_idx on public.listing_questions (listing_id, created_at desc);
alter table public.listing_questions enable row level security;
drop policy if exists listing_questions_read on public.listing_questions;
create policy listing_questions_read on public.listing_questions for select using (true);
revoke all on public.listing_questions from anon, authenticated;
grant select on public.listing_questions to anon, authenticated;

create or replace function public.ask_question(p_listing uuid, p_question text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_l public.listings; v_id uuid;
begin
  if auth.uid() is null or not public.is_active_user() then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform public.enforce_rate_limit('questions', 10, interval '1 hour');
  select * into v_l from public.listings where id = p_listing and status = 'active';
  if v_l.id is null then raise exception 'listing_unavailable' using errcode = 'P0002'; end if;
  if v_l.seller_id = auth.uid() then raise exception 'own_listing' using errcode = '22023'; end if;
  insert into public.listing_questions (listing_id, author_id, question) values (p_listing, auth.uid(), btrim(p_question)) returning id into v_id;
  perform public.notify(v_l.seller_id, 'new_message', 'Nouvelle question', left(v_l.title, 50) || ' : ' || left(btrim(p_question), 120), 'listing', v_l.id);
  return v_id;
end $$;

create or replace function public.answer_question(p_question uuid, p_answer text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_q public.listing_questions; v_l public.listings;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into v_q from public.listing_questions where id = p_question;
  select * into v_l from public.listings where id = v_q.listing_id;
  if v_l.id is null or v_l.seller_id <> auth.uid() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.listing_questions set answer = nullif(left(btrim(coalesce(p_answer, '')), 600), ''), answered_at = now() where id = p_question;
  perform public.notify(v_q.author_id, 'new_message', 'Le vendeur a répondu', left(v_l.title, 50) || ' : ' || left(btrim(p_answer), 120), 'listing', v_l.id);
end $$;

revoke all on function public.ask_question(uuid, text), public.answer_question(uuid, text) from public, anon;
grant execute on function public.ask_question(uuid, text), public.answer_question(uuid, text) to authenticated;
revoke all on function public.listing_price_drop() from public, anon, authenticated;
