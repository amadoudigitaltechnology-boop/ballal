-- BALLAL — Djomy retiré définitivement : tous les paiements passent par GeniusPay (XOF), Guinée comprise (carte).
-- L'historique des anciens paiements Djomy est conservé tel quel.
update public.app_settings
   set value = '["GN","SN","CI","BJ","CM","CD","CG","GA","SL"]'::jsonb
 where key = 'geniuspay_countries';
