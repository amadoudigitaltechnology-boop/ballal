-- Renommage : plus aucune notification ne dit « Ballal », tout dit « Bitiki ».
-- Réécrit les fonctions dont un texte visible contient encore l'ancien nom
-- (sans toucher à l'en-tête technique x-ballal-hook ni aux balises de journal BALLAL_SECURITY).
do $$
declare r record; d text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f' and (p.prosrc like '%Ballal%' or p.prosrc ~ 'BALLAL[^_]')
  loop
    d := pg_get_functiondef(r.oid);
    d := replace(d, 'Ballal', 'Bitiki');
    d := regexp_replace(d, 'BALLAL([^_])', 'Bitiki\1', 'g');
    execute d;
  end loop;
end $$;
update public.notifications set title = replace(replace(title, 'BALLAL', 'Bitiki'), 'Ballal', 'Bitiki'), body = replace(replace(body, 'BALLAL', 'Bitiki'), 'Ballal', 'Bitiki')
 where title ilike '%ballal%' or body ilike '%ballal%';
