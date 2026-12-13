-- Pruebas de la fase 29 (cierre del trabajo): se cierra un trabajo aprobado, se recalcula sin
-- cambiar el trabajo, la causa se valida y quien no ve costos no lee los cierres.
\set ON_ERROR_STOP 0
\set QUIET 1
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\set CLI 'aaaaaaaa-0000-0000-0000-000000000001'
\set TRAB 'f2900000-0000-0000-0000-000000000001'
\set BORR 'f2900000-0000-0000-0000-000000000002'
\i /tmp/supabase_fase29_cierre_trabajo.sql
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'JOAQUIN', id FROM public.roles WHERE clave = 'tecnico';
INSERT INTO public.cotizaciones (id, cliente_id, estado, trabajo_estado, titulo, subtotal, total, items, partidas, tipo_trabajo) VALUES
  (:'TRAB', :'CLI', 'Aprobada', 'terminado', 'Trabajo para cerrar', 1500000, 1500000, '[]', '[]', 'Electricidad'),
  (:'BORR', :'CLI', 'Borrador', NULL, 'Sin aprobar', 500000, 500000, '[]', '[]', NULL);

SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO public.cierres_trabajo (cotizacion_id, resumen, causa, aprendizaje)
VALUES (:'TRAB', '{"venta":1500000,"desvioMateriales":28,"valorHoraPropia":18704}', 'materiales', 'Cotizar con 30 % más de cable');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(created_by = :'CESAR' AND causa = 'materiales'), 'Se cierra un trabajo aprobado, con quién lo cerró'
  FROM public.cierres_trabajo WHERE cotizacion_id = :'TRAB';

-- Recalcular no cambia el trabajo ni quién lo cerró.
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
UPDATE public.cierres_trabajo SET resumen = '{"venta":1500000,"desvioMateriales":20}' WHERE cotizacion_id = :'TRAB';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT (resumen->>'desvioMateriales')::NUMERIC = 20 AND created_by = :'CESAR', 'Se recalcula conservando quién lo cerró'
  FROM public.cierres_trabajo WHERE cotizacion_id = :'TRAB';
INSERT INTO r (ok, txt) SELECT estado = 'Aprobada' AND total = 1500000, 'Cerrar no cambia el trabajo' FROM public.cotizaciones WHERE id = :'TRAB';

DO $$ BEGIN
  INSERT INTO public.cierres_trabajo (cotizacion_id) VALUES ('f2900000-0000-0000-0000-000000000002');
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Solo se cierra una cotización aprobada');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (SQLERRM LIKE '%aprobada%', 'Solo se cierra una cotización aprobada');
END $$;
DO $$ BEGIN
  UPDATE public.cierres_trabajo SET causa = 'mala_suerte' WHERE cotizacion_id = 'f2900000-0000-0000-0000-000000000001';
  INSERT INTO r (ok, txt) VALUES (FALSE, 'La causa es una de la lista');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'La causa es una de la lista');
END $$;

SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'El técnico no lee los cierres (son costos)' FROM public.cierres_trabajo;
DO $$ BEGIN
  INSERT INTO public.cierres_trabajo (cotizacion_id) VALUES ('f2900000-0000-0000-0000-000000000001');
  INSERT INTO r (ok, txt) VALUES (FALSE, 'El técnico no cierra trabajos');
EXCEPTION WHEN insufficient_privilege OR unique_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'El técnico no cierra trabajos');
END $$;
RESET ROLE;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
