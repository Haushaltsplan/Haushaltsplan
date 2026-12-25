-- YouTube-Kommentar-Co-Pilot komplett entfernt — alle Tabellen und Indizes droppen.

DROP TABLE IF EXISTS public.youtube_kommentar_video CASCADE;
DROP TABLE IF EXISTS public.youtube_kommentar_kanal CASCADE;
DROP TABLE IF EXISTS public.youtube_kommentar_hinweis CASCADE;
DROP TABLE IF EXISTS public.youtube_kommentar_geraet CASCADE;
DROP TABLE IF EXISTS public.youtube_kommentar_lauf CASCADE;

NOTIFY pgrst, 'reload schema';
