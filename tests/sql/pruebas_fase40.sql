-- Pruebas de la fase 40 (portal del cliente): registrarse crea la ficha y la solicitud, no toca a quien ya
-- era cliente, se corrige hasta firmar, y firmar sigue la misma solicitud. Datos inventados.
\set ON_ERROR_STOP 0
\set QUIET 1
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated, service_role; GRANT ALL ON SEQUENCE r_n_seq TO authenticated, service_role;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
-- Corre algo y dice si dio error (con ese código).
CREATE OR REPLACE FUNCTION pg_temp.falla(q TEXT, codigo TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN EXECUTE q; RETURN FALSE; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE = codigo; END $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set ANDES 'aaaaaaaa-0000-0000-0000-000000000001'
-- Lo que deja una propuesta firmada antes de esta fase.
DELETE FROM public.propuestas_visita;
INSERT INTO public.propuestas_visita (id, propuesta, estado, aceptada_at, nombre, firma) VALUES
 ('f4000000-0000-0000-0000-000000000000', '{"valores":[]}', 'Aceptada', '2026-12-23 12:00Z', 'Antigua Prueba', 'x');
UPDATE public.propuestas_visita SET registrada_at = NULL;
\i /tmp/supabase_fase40_portal_cliente.sql
SELECT pg_temp.como('');
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
DELETE FROM public.notificaciones;
DELETE FROM public.solicitudes WHERE origen = 'Propuesta de visita';
INSERT INTO r (ok, txt) SELECT registrada_at = aceptada_at, 'Las firmadas de antes quedan como registradas' FROM public.propuestas_visita WHERE nombre = 'Antigua Prueba';

-- ═══ 1. Quién puede ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO public.propuestas_visita (id, token, propuesta, valida_hasta)
 SELECT ('f4000000-0000-0000-0000-00000000000' || i)::UUID, ('f4000000-0000-4000-8000-00000000000' || i)::UUID, '{"valores":[{"id":"visita","neto":1.47}]}',
        CASE WHEN i = 5 THEN CURRENT_DATE - 3 ELSE CURRENT_DATE + 15 END FROM generate_series(1, 6) i;
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$INSERT INTO public.propuestas_visita (propuesta, registrada_at) VALUES ('{"valores":[]}', NOW())$$, '42501'), 'Nadie la crea ya registrada';
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$INSERT INTO public.propuestas_visita (propuesta, cliente_id, cliente_nuevo) VALUES ('{"valores":[]}', 'aaaaaaaa-0000-0000-0000-000000000001', TRUE)$$, '42501'), 'Ni con un cliente puesto';
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.registrar_propuesta_visita('f4000000-0000-4000-8000-000000000001', '{}')$$, '42501'), 'Desde la app no se registra por el cliente';
RESET ROLE;
SELECT pg_temp.como('');

-- ═══ 2. Se registra alguien nuevo ═══
SELECT count(*) AS antes FROM public.clientes \gset
\set ANA '{"nombre":"Ana Prueba","rut":null,"telefono":"+56 9 1234 5678","correo":"ana@ejemplo.cl","direccion":"Calle Uno 123","necesita":"Se corta la luz","horario":"En la tarde"}'
SET ROLE service_role;
INSERT INTO r (ok, txt) SELECT public.registrar_propuesta_visita('f4000000-0000-4000-8000-000000000009', :'ANA') = 'no_existe', 'Un enlace inventado no existe';
INSERT INTO r (ok, txt) SELECT public.registrar_propuesta_visita('f4000000-0000-4000-8000-000000000005', :'ANA') = 'vencida', 'Vencida no registra';
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.registrar_propuesta_visita('f4000000-0000-4000-8000-000000000001', '{"nombre":" ","necesita":"x"}')$$, '23514'), 'Sin nombre no registra';
INSERT INTO r (ok, txt) SELECT public.registrar_propuesta_visita('f4000000-0000-4000-8000-000000000001', :'ANA') = 'ok', 'Se registra';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = :antes + 1, 'Crea UNA ficha de cliente' FROM public.clientes;
INSERT INTO r (ok, txt) SELECT c.nombre_cliente = 'Ana Prueba' AND c.telefono = '+56 9 1234 5678' AND c.email = 'ana@ejemplo.cl' AND c.direccion = 'Calle Uno 123'
    AND c.tipo_persona = 'persona' AND c.origen = 'Propuesta de visita' AND c.estado = 'activo' AND c.rut = '' AND v.cliente_nuevo, 'Con sus datos y cómo llegó'
  FROM public.propuestas_visita v JOIN public.clientes c ON c.id = v.cliente_id WHERE v.id = 'f4000000-0000-0000-0000-000000000001';
INSERT INTO r (ok, txt) SELECT v.estado = 'Enviada' AND v.registrada_at IS NOT NULL AND s.cliente_id = v.cliente_id AND s.descripcion = 'Se corta la luz' AND s.prioridad = 'Media'
    AND s.observaciones LIKE '%todavía no firma%' AND s.info_adicional = 'Horario que le acomoda: En la tarde', 'Y su solicitud, que dice que falta la firma'
  FROM public.propuestas_visita v JOIN public.solicitudes s ON s.id = v.solicitud_id WHERE v.id = 'f4000000-0000-0000-0000-000000000001';
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(titulo = 'Se registró para una visita · Ana Prueba' AND url LIKE '/solicitudes?ver=%'), 'Avisa una vez' FROM public.notificaciones WHERE usuario_id = :'CESAR';

-- ═══ 3. Corrige sus datos y firma ═══
\set ANA2 '{"nombre":"Ana Prueba Soto","empresa":"Panadería Prueba","rut":"11.111.111-1","telefono":"+56 9 1234 5678","correo":"ana@ejemplo.cl","direccion":"Calle Dos 456","necesita":"Se corta la luz","horario":null,"valor_id":"visita","firma":"data:image/png;base64,AAAA","resumen":"Visita técnica: UF 1,75"}'
SET ROLE service_role;
SELECT public.registrar_propuesta_visita('f4000000-0000-4000-8000-000000000001', :'ANA2');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = :antes + 1 AND bool_or(empresa = 'Panadería Prueba' AND rut = '11.111.111-1' AND direccion = 'Calle Dos 456' AND tipo_persona = 'empresa'),
    'Al corregir se arregla su ficha, sin crear otra' FROM public.clientes;
UPDATE public.clientes SET direccion = 'Corregida por InnVolt' WHERE rut = '11.111.111-1';
SET ROLE service_role;
INSERT INTO r (ok, txt) SELECT pg_temp.falla($$SELECT public.aceptar_propuesta_visita('f4000000-0000-4000-8000-000000000001', '{"nombre":"Ana","necesita":"x","valor_id":"otro","firma":"x"}')$$, '23514'), 'El valor tiene que ser de la propuesta';
INSERT INTO r (ok, txt) SELECT public.aceptar_propuesta_visita('f4000000-0000-4000-8000-000000000001', :'ANA2') = 'ok', 'Firma';
INSERT INTO r (ok, txt) SELECT public.registrar_propuesta_visita('f4000000-0000-4000-8000-000000000001', :'ANA') = 'respondida', 'Firmada ya no se corrige';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT direccion = 'Corregida por InnVolt', 'Firmar no pisa lo que InnVolt corrigió en la ficha' FROM public.clientes WHERE rut = '11.111.111-1';
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(prioridad = 'Alta' AND observaciones = 'Visita técnica: UF 1,75' AND jsonb_array_length(historial) = 2), 'Es la misma solicitud, ahora firmada'
  FROM public.solicitudes WHERE origen = 'Propuesta de visita';
INSERT INTO r (ok, txt) SELECT count(*) = 2 AND count(*) FILTER (WHERE titulo = 'Visita técnica firmada · Panadería Prueba') = 1, 'Y avisa la firma' FROM public.notificaciones WHERE usuario_id = :'CESAR';

-- ═══ 4. Quien ya era cliente ═══
UPDATE public.clientes SET email = 'Compras@Andes.cl', telefono = '+56 2 2345 6789' WHERE id = :'ANDES';
SELECT count(*) AS antes FROM public.clientes \gset
SET ROLE service_role;
SELECT public.registrar_propuesta_visita('f4000000-0000-4000-8000-000000000002', '{"nombre":"Otra Persona","rut":"76543210k","telefono":"99999999","necesita":"Revisar tablero","direccion":"Otra 1"}');
SELECT public.registrar_propuesta_visita('f4000000-0000-4000-8000-000000000003', '{"nombre":"Otra Persona","correo":"compras@andes.cl","necesita":"Revisar tablero"}');
SELECT public.registrar_propuesta_visita('f4000000-0000-4000-8000-000000000004', '{"nombre":"Otra Persona","telefono":"223456789","rut":"22.222.222-2","necesita":"Revisar tablero"}');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT cliente_id = :'ANDES' AND NOT cliente_nuevo, 'Con su RUT, escrito de otra forma, usa su ficha' FROM public.propuestas_visita WHERE id = 'f4000000-0000-0000-0000-000000000002';
INSERT INTO r (ok, txt) SELECT cliente_id = :'ANDES' AND NOT cliente_nuevo, 'Sin RUT, por el correo' FROM public.propuestas_visita WHERE id = 'f4000000-0000-0000-0000-000000000003';
INSERT INTO r (ok, txt) SELECT cliente_id <> :'ANDES' AND cliente_nuevo, 'Mismo teléfono con otro RUT es otro cliente' FROM public.propuestas_visita WHERE id = 'f4000000-0000-0000-0000-000000000004';
INSERT INTO r (ok, txt) SELECT nombre_cliente = 'Comercial Andes' AND telefono = '+56 2 2345 6789' AND direccion IS DISTINCT FROM 'Otra 1', 'La ficha que ya existía no se toca' FROM public.clientes WHERE id = :'ANDES';
INSERT INTO r (ok, txt) SELECT count(*) = :antes + 1, 'Y no se duplica' FROM public.clientes;

-- ═══ 5. Firmar de una vez, y las solicitudes de la oficina ═══
DELETE FROM public.notificaciones;
SET ROLE service_role;
SELECT public.aceptar_propuesta_visita('f4000000-0000-4000-8000-000000000006', '{"nombre":"Luis Prueba","telefono":"+56 9 8765 4321","necesita":"Enchufes","valor_id":"visita","firma":"x","resumen":"Visita"}');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(titulo = 'Visita técnica firmada · Luis Prueba'), 'Si firma de una vez, avisa solo la firma' FROM public.notificaciones WHERE usuario_id = :'CESAR';
DELETE FROM public.notificaciones;
INSERT INTO public.solicitudes (descripcion, origen) VALUES ('Pide una visita por teléfono', 'Referido');
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(titulo = 'Nueva solicitud'), 'Las demás solicitudes avisan como siempre' FROM public.notificaciones WHERE usuario_id = :'CESAR';

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
