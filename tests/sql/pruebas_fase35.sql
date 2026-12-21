\set ON_ERROR_STOP 0
\set QUIET 1
-- Tarifas de mercado (fase 35): la migración no cambia valores, solo aplica quien configura, todo o
-- nada, queda en la auditoría y los cálculos guardados no cambian.
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated, anon; GRANT ALL ON SEQUENCE r_n_seq TO authenticated, anon;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
INSERT INTO public.roles (id, clave, nombre, permisos) VALUES ('f3500000-0000-0000-0000-0000000000aa', 'prueba_f35', 'Solo calcula', ARRAY['hh.ver']);
CREATE TEMP TABLE roles_antes AS SELECT * FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) VALUES (:'JOAQUIN', 'f3500000-0000-0000-0000-0000000000aa');

-- ═══ 1. La migración no toca tarifas, horas ni parámetros ═══
CREATE FUNCTION pg_temp.huella() RETURNS TEXT LANGUAGE sql AS $$
  SELECT md5((SELECT string_agg(c.nombre || c.tarifa_base, '|' ORDER BY c.nombre) FROM public.hh_cargos c)
    || (SELECT string_agg(t.nombre || t.hh_referencia || t.hh_apoyo || COALESCE(t.cargo_apoyo_id::TEXT, '-') || COALESCE(t.mercado_min_clp, 0), '|' ORDER BY t.categoria, t.nombre) FROM public.hh_trabajos_tipo t)
    || (SELECT p.horas_facturables_mes::TEXT || p.utilidad_minima FROM public.hh_parametros p));
$$;
CREATE TEMP TABLE antes AS SELECT pg_temp.huella() AS h;
\i /tmp/supabase_fase35_tarifas_mercado.sql
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO r (ok, txt) SELECT h = pg_temp.huella(), 'Volver a correrla no cambia tarifas, horas ni parámetros' FROM antes;
INSERT INTO r (ok, txt) SELECT minimo_salida_uf = 1.5, 'El mínimo por salida parte en 1,5 UF' FROM public.hh_parametros;
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Ningún rango de mercado inventado' FROM public.hh_trabajos_tipo WHERE mercado_min_clp IS NOT NULL OR mercado_max_clp IS NOT NULL OR mercado_fuente IS NOT NULL;
DO $$ BEGIN
  UPDATE public.hh_trabajos_tipo SET mercado_min_clp = 50000, mercado_max_clp = 20000 WHERE nombre = 'Visita técnica / diagnóstico';
  INSERT INTO r (ok, txt) VALUES (FALSE, 'El mínimo de mercado no pasa al máximo');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'El mínimo de mercado no pasa al máximo');
END $$;

-- Un cálculo guardado, para comprobar que no cambia.
CREATE TEMP TABLE f35 (clave TEXT PRIMARY KEY, id UUID);
INSERT INTO f35 SELECT 'maestro', id FROM public.hh_cargos WHERE nombre = 'Maestro electricista';
INSERT INTO f35 SELECT 'ayudante', id FROM public.hh_cargos WHERE nombre = 'Ayudante eléctrico';
INSERT INTO f35 SELECT 'visita', id FROM public.hh_trabajos_tipo WHERE nombre = 'Visita técnica / diagnóstico';
INSERT INTO f35 SELECT 'nvr', id FROM public.hh_trabajos_tipo WHERE nombre = 'Configuración NVR + app + usuarios';
GRANT ALL ON f35 TO authenticated;
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO f35 SELECT 'calculo', public.hh_guardar_calculo(
  jsonb_build_object('nombre', 'Guardado antes', 'uf_usada', 41400, 'usd_usada', 950, 'neto_clp', 41000, 'parametros', jsonb_build_object('horas_facturables_mes', 140)),
  jsonb_build_array(jsonb_build_object('descripcion', 'Visita', 'cargo_id', (SELECT id FROM f35 WHERE clave = 'maestro'), 'cargo_nombre', 'Maestro electricista', 'cargo_moneda', 'UF',
    'cargo_tarifa_base', 0.5, 'cargo_tarifa_clp', 20700, 'trabajo_tipo_id', (SELECT id FROM f35 WHERE clave = 'visita'), 'hh_referencia', 2,
    'cantidad', 1, 'horas_reales', 2, 'horas_cobradas', 2, 'subtotal_clp', 41400)));
RESET ROLE;
CREATE FUNCTION pg_temp.guardado() RETURNS TEXT LANGUAGE sql AS $$
  SELECT md5((SELECT to_jsonb(c)::TEXT FROM public.hh_calculos c WHERE c.id = (SELECT id FROM f35 WHERE clave = 'calculo'))
    || (SELECT string_agg(to_jsonb(l)::TEXT, '|' ORDER BY l.orden) FROM public.hh_calculo_lineas l WHERE l.calculo_id = (SELECT id FROM f35 WHERE clave = 'calculo')));
$$;
CREATE TEMP TABLE calculo_antes AS SELECT pg_temp.guardado() AS h;

-- ═══ 2. Sin hh.configurar no se aplica nada ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public.hh_aplicar_tarifas(jsonb_build_object('cargos', jsonb_build_array(jsonb_build_object('id', (SELECT id FROM f35 WHERE clave = 'maestro'), 'tarifa_base', 9))));
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Sin hh.configurar no se puede aplicar');
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r (ok, txt) VALUES (SQLERRM LIKE 'No tienes permiso%', 'Sin hh.configurar no se puede aplicar');
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', false);
SET ROLE anon;
DO $$ BEGIN
  PERFORM public.hh_aplicar_tarifas('{}'::JSONB);
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Sin sesión tampoco');
EXCEPTION WHEN OTHERS THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Sin sesión tampoco');
END $$;
RESET ROLE;
INSERT INTO r (ok, txt) SELECT h = pg_temp.huella(), 'Y todo queda como estaba' FROM antes;

-- ═══ 3. Un error a mitad de camino no deja cambios parciales ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public.hh_aplicar_tarifas(jsonb_build_object('horas_facturables_mes', 100,
    'cargos', jsonb_build_array(jsonb_build_object('id', (SELECT id FROM f35 WHERE clave = 'maestro'), 'tarifa_base', 0.55)),
    'trabajos', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'hh_referencia', 1, 'hh_apoyo', 0))));
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Un trabajo que ya no existe detiene todo');
EXCEPTION WHEN OTHERS THEN INSERT INTO r (ok, txt) VALUES (SQLERRM LIKE '%ya no existe%', 'Un trabajo que ya no existe detiene todo');
END $$;
DO $$ BEGIN
  PERFORM public.hh_aplicar_tarifas(jsonb_build_object('horas_facturables_mes', 100,
    'trabajos', jsonb_build_array(jsonb_build_object('id', (SELECT id FROM f35 WHERE clave = 'visita'), 'hh_referencia', 3, 'hh_apoyo', 0, 'mercado_min_clp', 9, 'mercado_max_clp', 1))));
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Un rango al revés detiene todo');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Un rango al revés detiene todo');
END $$;
RESET ROLE;
INSERT INTO r (ok, txt) SELECT h = pg_temp.huella(), 'Sin cambios parciales: ni las horas al mes ni las tarifas' FROM antes;

-- ═══ 4. Aplicar ═══
CREATE TEMP TABLE auditoria_antes AS SELECT count(*) AS n FROM public.auditoria WHERE tabla LIKE 'hh_%';
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
CREATE TEMP TABLE res AS SELECT public.hh_aplicar_tarifas(jsonb_build_object('horas_facturables_mes', 100,
  'cargos', jsonb_build_array(jsonb_build_object('id', (SELECT id FROM f35 WHERE clave = 'maestro'), 'tarifa_base', 0.55),
                              jsonb_build_object('id', (SELECT id FROM f35 WHERE clave = 'ayudante'), 'tarifa_base', 0.4)),
  'trabajos', jsonb_build_array(
    jsonb_build_object('id', (SELECT id FROM f35 WHERE clave = 'visita'), 'hh_referencia', 2, 'hh_apoyo', 0, 'cargo_apoyo_id', NULL,
      'mercado_min_clp', 20000, 'mercado_max_clp', 50000, 'mercado_fuente', 'academiaxray.cl', 'mercado_fecha', '2026-12-21'),
    jsonb_build_object('id', (SELECT id FROM f35 WHERE clave = 'nvr'), 'hh_referencia', 2, 'hh_apoyo', 0, 'cargo_apoyo_id', NULL)),
  'nuevos', jsonb_build_array(jsonb_build_object('categoria', 'Electricidad', 'nombre', 'Trabajo nuevo de la fase 35', 'unidad', 'punto', 'hh_referencia', 0.67,
    'cargo_principal_id', (SELECT id FROM f35 WHERE clave = 'maestro'), 'cargo_apoyo_id', (SELECT id FROM f35 WHERE clave = 'ayudante'), 'hh_apoyo', 0.67,
    'tipo_tarea_clave', 'terreno')))) AS j;
RESET ROLE;
INSERT INTO r (ok, txt) SELECT (j->>'cargos')::INT = 2 AND (j->>'trabajos')::INT = 2 AND (j->>'nuevos')::INT = 1, 'Aplica y dice cuántos cambió' FROM res;
INSERT INTO r (ok, txt) SELECT (SELECT horas_facturables_mes FROM public.hh_parametros) = 100
  AND (SELECT tarifa_base FROM public.hh_cargos WHERE id = (SELECT id FROM f35 WHERE clave = 'maestro')) = 0.55
  AND (SELECT mercado_max_clp = 50000 AND mercado_fecha = '2026-12-21' AND precio_mercado_ref IS NOT NULL FROM public.hh_trabajos_tipo WHERE id = (SELECT id FROM f35 WHERE clave = 'visita'))
  AND (SELECT hh_apoyo = 0 AND cargo_apoyo_id IS NULL FROM public.hh_trabajos_tipo WHERE id = (SELECT id FROM f35 WHERE clave = 'nvr'))
  AND (SELECT hh_referencia = 0.67 AND activo FROM public.hh_trabajos_tipo WHERE nombre = 'Trabajo nuevo de la fase 35'), 'Quedan los valores confirmados';
INSERT INTO r (ok, txt) SELECT (SELECT count(*) FROM public.auditoria WHERE tabla LIKE 'hh_%') - n = 6, 'La auditoría anota los 6 cambios' FROM auditoria_antes;
INSERT INTO r (ok, txt) SELECT h = pg_temp.guardado(), 'El cálculo guardado no cambió' FROM calculo_antes;

-- Todo como estaba.
SELECT set_config('request.jwt.claim.sub', '', false);
DELETE FROM public.hh_calculos WHERE id = (SELECT id FROM f35 WHERE clave = 'calculo');
DELETE FROM public.hh_trabajos_tipo WHERE nombre = 'Trabajo nuevo de la fase 35';
DELETE FROM public.usuario_roles WHERE rol_id = 'f3500000-0000-0000-0000-0000000000aa';
DELETE FROM public.roles WHERE id = 'f3500000-0000-0000-0000-0000000000aa';
INSERT INTO public.usuario_roles SELECT * FROM roles_antes ON CONFLICT DO NOTHING;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
