\set ON_ERROR_STOP 0
\set QUIET 1
-- Pruebas de la fase 42 (finanzas desde cero): el corte se pone una sola vez, se guarda por día, los
-- trabajos que quedan fuera existen, y solo lo cambia quien ve los sueldos.
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
CREATE FUNCTION pg_temp.rechaza(p_sql TEXT, p_txt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  INSERT INTO r (ok, txt) VALUES (FALSE, p_txt);
EXCEPTION WHEN check_violation OR insufficient_privilege THEN
  INSERT INTO r (ok, txt) VALUES (TRUE, p_txt);
END $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\set TRABAJO 'cccccccc-0000-0000-0000-000000000001'
SELECT set_config('request.jwt.claim.sub', '', false);
CREATE TEMP TABLE ajustes_antes AS SELECT ppm_pct, tasa_renta_pct, contabilidad_desde, fijos_desde, trabajos_fuera FROM public.ajustes_cotizacion WHERE id = 1;

-- ═══ 1. El corte se pone una vez y volver a correr el archivo no lo pisa ═══
INSERT INTO r (ok, txt) SELECT contabilidad_desde = '2026-12-24' AND fijos_desde = '2027-01-01' AND trabajos_fuera = '{}', 'Parte el 24 de diciembre, con los sueldos desde enero y sin trabajos fuera' FROM public.ajustes_cotizacion WHERE id = 1;
UPDATE public.ajustes_cotizacion SET contabilidad_desde = '2026-12-01', fijos_desde = '2026-12-01' WHERE id = 1;
\i /tmp/supabase_fase42_finanzas_desde.sql
INSERT INTO r (ok, txt) SELECT contabilidad_desde = '2026-12-01' AND fijos_desde = '2026-12-01', 'Volver a correr la fase no cambia lo elegido' FROM public.ajustes_cotizacion WHERE id = 1;
INSERT INTO r (ok, txt) SELECT count(*) = 1, 'Queda una sola función para guardar los ajustes' FROM pg_proc WHERE proname = 'guardar_ajustes_finanzas';

INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
CREATE TEMP TABLE roles_antes AS SELECT * FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';

-- ═══ 2. Se guarda ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
SELECT public.guardar_ajustes_finanzas(0.125, 12.5, '2026-11-18', '2026-12-20', ARRAY[:'TRABAJO', 'dddddddd-0000-0000-0000-00000000dead']::UUID[]);
INSERT INTO r (ok, txt) SELECT contabilidad_desde = '2026-11-18' AND fijos_desde = '2026-12-01', 'La cuenta parte un día; los sueldos, un mes' FROM public.ajustes_cotizacion WHERE id = 1;
INSERT INTO r (ok, txt) SELECT trabajos_fuera = ARRAY[:'TRABAJO']::UUID[], 'Queda fuera el trabajo elegido, no uno que no existe' FROM public.ajustes_cotizacion WHERE id = 1;
SELECT public.guardar_ajustes_finanzas(0.125, 12.5, '2026-11-18', '2026-10-01', NULL);
INSERT INTO r (ok, txt) SELECT fijos_desde = '2026-11-01' AND trabajos_fuera = '{}', 'Los sueldos no parten antes que la cuenta, y sin lista no queda ninguno fuera' FROM public.ajustes_cotizacion WHERE id = 1;
SELECT pg_temp.rechaza($$SELECT public.guardar_ajustes_finanzas(8, 12.5, '2026-11-01', '2026-11-01', '{}')$$, 'Un PPM de 8 % no se guarda');
SELECT pg_temp.rechaza($$SELECT public.guardar_ajustes_finanzas(0.125, 12.5, NULL, '2026-11-01', '{}')$$, 'Ni una cuenta sin fecha');
SELECT pg_temp.rechaza($$SELECT public.guardar_ajustes_finanzas(0.125, 12.5, (CURRENT_DATE + 45), '2026-11-01', '{}')$$, 'Ni una que parte en un mes que no llega');
RESET ROLE;

-- ═══ 3. Quién lo cambia ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
SELECT pg_temp.rechaza($$SELECT public.guardar_ajustes_finanzas(0.125, 12.5, '2026-11-01', '2026-11-01', '{}')$$, 'Sin permiso no se cambia');
RESET ROLE;

-- Todo como estaba.
SELECT set_config('request.jwt.claim.sub', '', false);
UPDATE public.ajustes_cotizacion a SET ppm_pct = b.ppm_pct, tasa_renta_pct = b.tasa_renta_pct, contabilidad_desde = b.contabilidad_desde,
  fijos_desde = b.fijos_desde, trabajos_fuera = b.trabajos_fuera FROM ajustes_antes b WHERE a.id = 1;
INSERT INTO public.usuario_roles SELECT * FROM roles_antes ON CONFLICT DO NOTHING;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
