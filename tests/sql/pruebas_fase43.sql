\set ON_ERROR_STOP 0
\set QUIET 1
-- Pruebas de la fase 43 (una cotización entre varios): quién entra al canal y quién manda cambios, a quién
-- se puede invitar, y que el descuento de un material que no se cobra no pida aprobación.
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
CREATE FUNCTION pg_temp.canal(c TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('realtime.topic', c, false); $$;
CREATE FUNCTION pg_temp.rechaza(p_sql TEXT, p_txt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  INSERT INTO r (ok, txt) VALUES (FALSE, p_txt);
EXCEPTION WHEN check_violation OR insufficient_privilege THEN
  INSERT INTO r (ok, txt) VALUES (TRUE, p_txt);
END $$;
CREATE FUNCTION pg_temp.manda(p_ext TEXT, p_txt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO realtime.messages (topic, extension) VALUES (realtime.topic(), p_ext);
  INSERT INTO r (ok, txt) VALUES (TRUE, p_txt);
EXCEPTION WHEN insufficient_privilege THEN
  INSERT INTO r (ok, txt) VALUES (FALSE, p_txt);
END $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\set COT 'c4300000-0000-0000-0000-000000000001'
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
CREATE TEMP TABLE roles_antes AS SELECT * FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.cotizaciones (id, cliente_id, estado, titulo, subtotal, iva, total, items, partidas)
VALUES (:'COT', 'aaaaaaaa-0000-0000-0000-000000000001', 'Borrador', 'Entre dos', 100000, 19000, 119000,
        '[{"id":"l1","partidaId":"p1","descripcion":"Tablero","categoria":"material","descuento":30,"sinCobro":true},
          {"id":"l2","partidaId":"p1","descripcion":"Instalar","categoria":"mano_obra","descuento":10}]', '[{"id":"p1","nombre":"Sala"}]');

-- ═══ 1. El descuento ═══
INSERT INTO r (ok, txt) SELECT public.cot_descuento_mayor(c) = 10, 'El descuento de un material que no se cobra no cuenta (' || public.cot_descuento_mayor(c) || ')' FROM public.cotizaciones c WHERE id = :'COT';
INSERT INTO r (ok, txt) SELECT public.cot_descuento_mayor(jsonb_populate_record(c, '{"items":[{"id":"l1","partidaId":"p1","categoria":"material","descuento":30}]}')) = 30, 'Si se cobra, sí cuenta' FROM public.cotizaciones c WHERE id = :'COT';

-- ═══ 2. Quien puede editar cotizaciones entra y manda ═══
SELECT pg_temp.canal('cotizacion:c4300000-0000-0000-0000-000000000001');
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
SELECT pg_temp.manda('presence', 'Quien edita entra al canal');
SELECT pg_temp.manda('broadcast', 'Y manda sus cambios');
INSERT INTO r (ok, txt) SELECT count(*) = 2, 'Y recibe los de los demás' FROM realtime.messages;
SELECT pg_temp.canal('cotizacion:c4300000-0000-0000-0000-00000000dead');
SELECT pg_temp.rechaza($$INSERT INTO realtime.messages (topic, extension) VALUES ('x', 'broadcast')$$, 'El canal de una cotización que no existe no se abre');
SELECT pg_temp.canal('otra-cosa');
SELECT pg_temp.rechaza($$INSERT INTO realtime.messages (topic, extension) VALUES ('x', 'broadcast')$$, 'Ni un canal que no es de una cotización');
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Ahí tampoco se lee' FROM realtime.messages;
RESET ROLE;

-- ═══ 3. Quien no ve cotizaciones, no entra ni se puede invitar ═══
SELECT pg_temp.canal('cotizacion:c4300000-0000-0000-0000-000000000001');
SET ROLE authenticated;
SELECT pg_temp.rechaza($$SELECT public.cot_invitar('c4300000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222')$$, 'No se invita a quien no puede ver cotizaciones');
RESET ROLE;
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Sin permiso no se lee nada del canal' FROM realtime.messages;
SELECT pg_temp.rechaza($$INSERT INTO realtime.messages (topic, extension) VALUES ('x', 'presence')$$, 'Ni se entra');
RESET ROLE;

-- ═══ 4. Quien solo mira, mira en vivo pero no cambia ═══
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'JOAQUIN', id FROM public.roles WHERE clave = 'solo_lectura';
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
SELECT pg_temp.manda('presence', 'Quien solo mira entra');
INSERT INTO r (ok, txt) SELECT count(*) > 0, 'Y ve los cambios' FROM realtime.messages;
SELECT pg_temp.rechaza($$INSERT INTO realtime.messages (topic, extension) VALUES ('x', 'broadcast')$$, 'Pero no manda cambios');
SELECT pg_temp.rechaza($$SELECT public.cot_invitar('c4300000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111')$$, 'Ni invita');
RESET ROLE;

-- ═══ 5. Invitar ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
SELECT public.cot_invitar(:'COT', :'JOAQUIN');
SELECT public.cot_invitar(:'COT', :'JOAQUIN');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(url = '/cotizador?edit=c4300000-0000-0000-0000-000000000001' AND titulo LIKE '% te invita a editar la cotización IV-%'),
  'Le llega un aviso con el enlace, uno solo aunque se toque dos veces' FROM public.notificaciones WHERE usuario_id = :'JOAQUIN' AND tipo = 'cotizacion_en_vivo';
SET ROLE authenticated;
SELECT pg_temp.rechaza($$SELECT public.cot_invitar('c4300000-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222')$$, 'A una que no existe no se invita');
SELECT pg_temp.rechaza($$SELECT public.cot_invitar('cccccccc-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222')$$, 'Ni a una que ya no está en borrador');
RESET ROLE;

-- Todo como estaba.
SELECT set_config('request.jwt.claim.sub', '', false);
DELETE FROM realtime.messages;
DELETE FROM public.cotizaciones WHERE id = :'COT';
DELETE FROM public.notificaciones WHERE tipo = 'cotizacion_en_vivo';
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles SELECT * FROM roles_antes ON CONFLICT DO NOTHING;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
