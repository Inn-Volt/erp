-- Pruebas de la fase 39 (propuesta de visita técnica firmada en línea): quién la crea y la ve, que se
-- acepta una sola vez y vigente, que crea la solicitud con su aviso, y anular. Datos inventados.
\set ON_ERROR_STOP 0
\set QUIET 1
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated, service_role; GRANT ALL ON SEQUENCE r_n_seq TO authenticated, service_role;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
-- Corre algo y dice si dio error (con ese código).
CREATE OR REPLACE FUNCTION pg_temp.falla(q TEXT, codigo TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN EXECUTE q; RETURN FALSE; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE = codigo; END $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\i /tmp/supabase_fase39_propuesta_visita.sql
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'JOAQUIN', id FROM public.roles WHERE clave = 'solo_lectura' ON CONFLICT DO NOTHING;
DELETE FROM public.notificaciones;

-- ═══ 1. Crear y ver ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO public.propuestas_visita (id, token, propuesta, valida_hasta) VALUES
 ('f3900000-0000-0000-0000-000000000001', 'f3900000-0000-4000-8000-000000000001', '{"valores":[{"id":"visita","neto":1.47}]}', CURRENT_DATE + 15),
 ('f3900000-0000-0000-0000-000000000002', 'f3900000-0000-4000-8000-000000000002', '{"valores":[{"id":"visita","neto":1.47}]}', CURRENT_DATE - 3),
 ('f3900000-0000-0000-0000-000000000003', 'f3900000-0000-4000-8000-000000000003', '{"valores":[{"id":"visita","neto":1.47}]}', NULL);
INSERT INTO r (ok, txt) SELECT count(*) = 3 AND bool_and(enviada_por = :'CESAR' AND estado = 'Enviada'), 'Quien cotiza crea los envíos a su nombre' FROM public.propuestas_visita;
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$INSERT INTO public.propuestas_visita (propuesta, estado, aceptada_at, nombre, firma) VALUES ('{"valores":[]}', 'Aceptada', NOW(), 'X', 'x')$$, '42501'), 'Nadie la crea ya aceptada';
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$INSERT INTO public.propuestas_visita (propuesta, enviada_por) VALUES ('{"valores":[]}', '22222222-2222-2222-2222-222222222222')$$, '42501'), 'Ni a nombre de otra persona';
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$UPDATE public.propuestas_visita SET propuesta = '{"valores":[]}'$$, '42501'), 'Lo enviado no se edita';
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.aceptar_propuesta_visita('f3900000-0000-4000-8000-000000000001', '{}')$$, '42501'), 'Desde la app no se puede firmar por el cliente';
RESET ROLE;
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Quien no cotiza no ve los envíos (traen RUT y firma)' FROM public.propuestas_visita;
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$INSERT INTO public.propuestas_visita (propuesta) VALUES ('{"valores":[]}')$$, '42501'), 'Ni los crea';
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.anular_propuesta_visita('f3900000-0000-0000-0000-000000000003')$$, '42501'), 'Ni los anula';
RESET ROLE;

-- ═══ 2. El cliente la acepta (servidor, sin sesión) ═══
SELECT pg_temp.como('');
SET ROLE service_role;
\set DATOS '{"nombre":"Ana Prueba","rut":"76543210k","telefono":"+56 9 1111 1111","correo":"ana@ejemplo.cl","direccion":"Calle Uno 123","necesita":"Se corta la luz","horario":"En la tarde","valor_id":"visita","firma":"data:image/png;base64,AAAA","resumen":"Visita técnica: UF 1,75"}'
INSERT INTO r (ok, txt) SELECT public.aceptar_propuesta_visita('f3900000-0000-4000-8000-000000000009', :'DATOS') = 'no_existe', 'Un enlace inventado no existe';
INSERT INTO r (ok, txt) SELECT public.aceptar_propuesta_visita('f3900000-0000-4000-8000-000000000002', :'DATOS') = 'vencida', 'Vencida no se acepta';
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.aceptar_propuesta_visita('f3900000-0000-4000-8000-000000000001', '{"nombre":"Ana","necesita":"x","valor_id":"otro","firma":"x"}')$$, '23514'), 'El valor elegido tiene que ser de la propuesta';
INSERT INTO r (ok, txt) SELECT public.aceptar_propuesta_visita('f3900000-0000-4000-8000-000000000001', :'DATOS') = 'ok', 'Vigente se acepta';
INSERT INTO r (ok, txt) SELECT public.aceptar_propuesta_visita('f3900000-0000-4000-8000-000000000001', :'DATOS') = 'respondida', 'Una sola vez';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT v.estado = 'Aceptada' AND v.nombre = 'Ana Prueba' AND v.firma LIKE 'data:image/png%' AND v.aceptada_at IS NOT NULL AND v.vista_at IS NOT NULL, 'Queda con la firma y los datos'
  FROM public.propuestas_visita v WHERE v.id = 'f3900000-0000-0000-0000-000000000001';
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(s.contacto = 'Ana Prueba' AND s.contacto_telefono = '+56 9 1111 1111' AND s.direccion = 'Calle Uno 123'
    AND s.descripcion = 'Se corta la luz' AND s.info_adicional = 'Horario que le acomoda: En la tarde' AND s.observaciones = 'Visita técnica: UF 1,75' AND s.estado = 'NUEVA'),
    'Crea UNA solicitud con sus datos' FROM public.solicitudes s WHERE s.origen = 'Propuesta de visita';
INSERT INTO r (ok, txt) SELECT s.cliente_id = 'aaaaaaaa-0000-0000-0000-000000000001', 'Con el cliente que ya tenía ese RUT (escrito de otra forma)'
  FROM public.solicitudes s JOIN public.propuestas_visita v ON v.solicitud_id = s.id;
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(n.titulo = 'Visita técnica firmada · Ana Prueba' AND n.url = '/solicitudes?ver=' || v.solicitud_id),
    'Avisa una vez, y el aviso abre la solicitud'
  FROM public.notificaciones n CROSS JOIN public.propuestas_visita v WHERE v.solicitud_id IS NOT NULL AND n.usuario_id = :'CESAR';

-- ═══ 3. Anular, y borrar la solicitud ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
SELECT public.anular_propuesta_visita('f3900000-0000-0000-0000-000000000003');
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.anular_propuesta_visita('f3900000-0000-0000-0000-000000000001')$$, '23514'), 'Una firmada no se anula';
RESET ROLE;
SELECT pg_temp.como('');
INSERT INTO r (ok, txt) SELECT public.aceptar_propuesta_visita('f3900000-0000-4000-8000-000000000003', :'DATOS') = 'anulada', 'El enlace anulado ya no sirve';
DELETE FROM public.solicitudes WHERE origen = 'Propuesta de visita';
INSERT INTO r (ok, txt) SELECT estado = 'Aceptada' AND solicitud_id IS NULL, 'Si se borra la solicitud, la propuesta firmada queda'
  FROM public.propuestas_visita WHERE id = 'f3900000-0000-0000-0000-000000000001';

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
