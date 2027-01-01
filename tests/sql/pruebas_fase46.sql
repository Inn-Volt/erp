\set ON_ERROR_STOP 0
\set QUIET 1
-- Pruebas de la fase 46: la propuesta se anota con un nombre interno, una anulada o vencida se restaura con
-- su mismo enlace, y el informe recuerda su solicitud. Datos inventados.
-- Las pruebas de la fase 34 la vuelven a correr: después va la 46, como dice su archivo.
\i /tmp/supabase_fase46_visita_a_solicitud.sql
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated, service_role; GRANT ALL ON SEQUENCE r_n_seq TO authenticated, service_role;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
CREATE OR REPLACE FUNCTION pg_temp.falla(q TEXT, codigo TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN EXECUTE q; RETURN FALSE; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE = codigo; END $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\set P1 'f4600000-0000-0000-0000-000000000001'
\set P2 'f4600000-0000-0000-0000-000000000002'
\set P3 'f4600000-0000-0000-0000-000000000003'
\set SOL 'f4600000-0000-0000-0000-0000000000a1'
\set VIS 'f4600000-0000-0000-0000-0000000000b1'
\set INF 'f4600000-0000-0000-0000-0000000000c1'
SELECT pg_temp.como('');
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
CREATE TEMP TABLE roles_antes AS SELECT * FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
SELECT (NOW() AT TIME ZONE 'America/Santiago')::DATE AS hoy \gset

-- ═══ 1. El nombre ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO public.propuestas_visita (id, token, referencia, propuesta, valida_hasta) VALUES
 (:'P1', 'f4600000-0000-4000-8000-000000000001', 'Edificio de prueba', '{"valores":[{"id":"visita","neto":1.68}],"dias_validez":15}', :'hoy'::DATE + 3),
 (:'P2', 'f4600000-0000-4000-8000-000000000002', 'Vencida', '{"valores":[],"dias_validez":15}', :'hoy'::DATE - 2),
 (:'P3', 'f4600000-0000-4000-8000-000000000003', 'Sin fecha', '{"valores":[],"dias_validez":0}', NULL);
INSERT INTO r (ok, txt) SELECT referencia = 'Edificio de prueba', 'Se anota con un nombre' FROM public.propuestas_visita WHERE id = :'P1';
SELECT public.nombrar_propuesta_visita(:'P1', '  Edificio Los Robles ');
INSERT INTO r (ok, txt) SELECT referencia = 'Edificio Los Robles', 'El nombre se cambia' FROM public.propuestas_visita WHERE id = :'P1';
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.nombrar_propuesta_visita('f4600000-0000-0000-0000-000000000001', '  ')$$, '23514'), 'Pero no queda vacío';

-- ═══ 2. Restaurar ═══
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.restaurar_propuesta_visita('f4600000-0000-0000-0000-000000000001')$$, '23514'), 'Una vigente no se restaura';
SELECT public.anular_propuesta_visita(:'P1');
SELECT public.restaurar_propuesta_visita(:'P1');
INSERT INTO r (ok, txt) SELECT estado = 'Enviada' AND valida_hasta = :'hoy'::DATE + 15 AND token = 'f4600000-0000-4000-8000-000000000001', 'Una anulada vuelve a servir: mismo enlace y sus días desde hoy'
  FROM public.propuestas_visita WHERE id = :'P1';
SELECT public.restaurar_propuesta_visita(:'P2');
INSERT INTO r (ok, txt) SELECT estado = 'Enviada' AND valida_hasta = :'hoy'::DATE + 15, 'Una vencida también' FROM public.propuestas_visita WHERE id = :'P2';
SELECT public.anular_propuesta_visita(:'P3');
SELECT public.restaurar_propuesta_visita(:'P3');
INSERT INTO r (ok, txt) SELECT estado = 'Enviada' AND valida_hasta IS NULL, 'La que no tenía fecha sigue sin fecha' FROM public.propuestas_visita WHERE id = :'P3';
SELECT pg_temp.como(:'JOAQUIN');
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.restaurar_propuesta_visita('f4600000-0000-0000-0000-000000000003')$$, '42501')
  AND pg_temp.falla($$SELECT public.nombrar_propuesta_visita('f4600000-0000-0000-0000-000000000003', 'x')$$, '42501'), 'Sin permiso, ni una ni la otra';
RESET ROLE;
SELECT pg_temp.como('');
SET ROLE service_role;
SELECT public.aceptar_propuesta_visita('f4600000-0000-4000-8000-000000000001', '{"nombre":"Rosa Prueba","telefono":"+56 9 7777 0046","necesita":"Revisar tablero","valor_id":"visita","firma":"x","resumen":"Visita"}');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT v.estado = 'Aceptada' AND v.nombre = 'Rosa Prueba' AND v.referencia = 'Edificio Los Robles' AND s.id IS NOT NULL, 'Restaurada se firma: queda el nombre del cliente, el interno y su solicitud'
  FROM public.propuestas_visita v LEFT JOIN public.solicitudes s ON s.id = v.solicitud_id WHERE v.id = :'P1';
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.restaurar_propuesta_visita('f4600000-0000-0000-0000-000000000001')$$, '23514'), 'Una firmada no se restaura';

-- ═══ 3. El informe y su solicitud ═══
RESET ROLE;
SELECT pg_temp.como('');
INSERT INTO public.solicitudes (id, descripcion) VALUES (:'SOL', 'Se corta la luz');
INSERT INTO public.agendamientos (id, solicitud_id, titulo, fecha) VALUES (:'VIS', :'SOL', 'Visita de prueba', :'hoy');
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO public.informes_servicio (id, titulo, agendamiento_id) VALUES (:'INF', 'Desde la visita', :'VIS');
INSERT INTO r (ok, txt) SELECT solicitud_id = :'SOL', 'El informe de una visita toma su solicitud' FROM public.informes_servicio WHERE id = :'INF';
UPDATE public.informes_servicio SET estado = 'terminado' WHERE id = :'INF';
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$UPDATE public.informes_servicio SET titulo = 'Otro' WHERE id = 'f4600000-0000-0000-0000-0000000000c1'$$, '23514'), 'Terminado sigue sin editarse';
RESET ROLE;
DELETE FROM public.solicitudes WHERE id = :'SOL';
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(solicitud_id IS NULL AND estado = 'terminado'), 'Borrar la solicitud no choca con el informe terminado' FROM public.informes_servicio WHERE id = :'INF';

-- Todo queda como estaba.
SELECT pg_temp.como('');
INSERT INTO public.usuario_roles SELECT * FROM roles_antes ON CONFLICT DO NOTHING;
SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
