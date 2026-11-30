-- Formules de boost (articles et boutiques) : Starter 5 j · 4 $, Standard 9 j · 8 $, Premium 15 j · 20 $ (1 $ = 8 800 GNF).
update public.app_settings
   set value = '[{"name": "Starter", "days": 5, "price_gnf": 35200}, {"name": "Standard", "days": 9, "price_gnf": 70400}, {"name": "Premium", "days": 15, "price_gnf": 176000}]'::jsonb,
       updated_at = now()
 where key = 'boost_plans';
