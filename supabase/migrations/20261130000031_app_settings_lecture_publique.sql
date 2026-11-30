-- Les réglages publics (taux des devises, tarifs) doivent se lire avant la connexion. La règle d'accès limite déjà aux lignes is_public.
grant select on public.app_settings to anon;
