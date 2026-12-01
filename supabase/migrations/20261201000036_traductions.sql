-- Traductions de l'interface (faites une fois par l'IA, partagées par tous les utilisateurs).
create table if not exists public.ui_translations (
  lang text not null check (lang in ('en', 'ar', 'zh', 'pt', 'es')),
  src text not null check (char_length(src) <= 2000),
  dst text not null check (char_length(dst) <= 4000),
  primary key (lang, src)
);
alter table public.ui_translations enable row level security;
drop policy if exists ui_translations_read on public.ui_translations;
create policy ui_translations_read on public.ui_translations for select to anon, authenticated using (true);
revoke all on public.ui_translations from anon, authenticated;
grant select on public.ui_translations to anon, authenticated;
