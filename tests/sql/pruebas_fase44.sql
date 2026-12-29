\set ON_ERROR_STOP 0
\set QUIET 1
-- Pruebas de la fase 44 (gastos en un informe o una tarea): se rinden ahí, el de un informe de un trabajo
-- suma a su costo, el destino sigue siendo obligatorio y borrar el informe no borra lo que se debe.
-- Las pruebas de la fase 19 la vuelven a correr (y con ella sus reglas de gastos): después va la 44, como dice su archivo.
\i /tmp/supabase_fase44_gastos_informe_tarea.sql
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\set COT 'f4400000-0000-0000-0000-0000000000c1'
\set SUELTO 'f4400000-0000-0000-0000-000000000001'
\set DEL_TRABAJO 'f4400000-0000-0000-0000-000000000002'
\set TAREA 'f4400000-0000-0000-0000-000000000003'
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
CREATE TEMP TABLE roles_antes AS SELECT * FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'JOAQUIN', id FROM public.roles WHERE clave = 'tecnico';
INSERT INTO public.cotizaciones (id, cliente_id, estado, titulo, subtotal, iva, total)
VALUES (:'COT', 'aaaaaaaa-0000-0000-0000-000000000001', 'Aprobada', 'Trabajo de prueba', 100000, 19000, 119000);
INSERT INTO public.informes_servicio (id, tipo, titulo, cliente_nombre, tecnico_id, created_by, cotizacion_id) VALUES
 (:'SUELTO', 'correctivo', 'Informe suelto', 'Cliente de prueba', :'JOAQUIN', :'JOAQUIN', NULL),
 (:'DEL_TRABAJO', 'correctivo', 'Informe del trabajo', 'Cliente de prueba', :'JOAQUIN', :'JOAQUIN', :'COT');
INSERT INTO public.tareas (id, titulo, asignado_id, creado_por) VALUES (:'TAREA', 'Retirar el medidor', :'JOAQUIN', :'JOAQUIN');

-- ═══ 1. Se rinde en un informe o en una tarea ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO public.gastos (id, monto, categoria, informe_id, boleta_path) VALUES ('f44a0000-0000-0000-0000-000000000001', 5000, 'peaje', :'SUELTO', 'gastos/a.pdf');
INSERT INTO public.gastos (id, monto, categoria, informe_id, boleta_path) VALUES ('f44a0000-0000-0000-0000-000000000002', 7000, 'combustible', :'DEL_TRABAJO', 'gastos/b.jpg');
INSERT INTO public.gastos (id, monto, categoria, tarea_id, boleta_path) VALUES ('f44a0000-0000-0000-0000-000000000003', 3000, 'transporte', :'TAREA', 'gastos/c.jpg');
INSERT INTO r (ok, txt) SELECT count(*) = 3 AND bool_and(estado = 'rendido'), 'Un técnico rinde en un informe y en una tarea' FROM public.gastos WHERE id::TEXT LIKE 'f44a%';
INSERT INTO r (ok, txt) SELECT cotizacion_id IS NULL, 'El de un informe sin trabajo no toca ningún trabajo' FROM public.gastos WHERE id = 'f44a0000-0000-0000-0000-000000000001';
INSERT INTO r (ok, txt) SELECT cotizacion_id = :'COT', 'El de un informe de un trabajo suma a ese trabajo' FROM public.gastos WHERE id = 'f44a0000-0000-0000-0000-000000000002';
UPDATE public.gastos SET monto = 8000, cotizacion_id = NULL WHERE id = 'f44a0000-0000-0000-0000-000000000002';
INSERT INTO r (ok, txt) SELECT cotizacion_id = :'COT' AND monto = 8000, 'Al corregirlo sigue en el trabajo' FROM public.gastos WHERE id = 'f44a0000-0000-0000-0000-000000000002';
DO $$ BEGIN
  INSERT INTO public.gastos (monto, categoria, boleta_path) VALUES (1000, 'otro', 'gastos/d.jpg');
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Sin destino no se rinde');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Sin destino no se rinde');
END $$;
DO $$ BEGIN
  UPDATE public.gastos SET tarea_id = NULL WHERE id = 'f44a0000-0000-0000-0000-000000000003';
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Ni se le quita el destino a uno rendido');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Ni se le quita el destino a uno rendido');
END $$;
RESET ROLE;
INSERT INTO r (ok, txt) SELECT bool_or(cuerpo LIKE 'IT-%') AND bool_or(cuerpo LIKE 'Retirar el medidor%'), 'El aviso dice de qué informe o tarea es'
  FROM public.notificaciones WHERE tipo = 'gasto_rendido' AND usuario_id = :'CESAR';

-- ═══ 2. Borrar el informe no borra el gasto, y se puede pagar ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
UPDATE public.gastos SET estado = 'reembolsado' WHERE id = 'f44a0000-0000-0000-0000-000000000001';
RESET ROLE;
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
DELETE FROM public.informes_servicio WHERE id IN (:'SUELTO', :'DEL_TRABAJO');
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Quien hizo el borrador lo borra aunque tenga gastos (y uno ya pagado)' FROM public.informes_servicio WHERE id IN (:'SUELTO', :'DEL_TRABAJO');
INSERT INTO r (ok, txt) SELECT count(*) = 2 AND bool_and(informe_id IS NULL) AND count(cotizacion_id) = 1 AND count(*) FILTER (WHERE estado = 'reembolsado') = 1,
  'Los gastos quedan como estaban, y el del trabajo sigue en su trabajo' FROM public.gastos WHERE id IN ('f44a0000-0000-0000-0000-000000000001', 'f44a0000-0000-0000-0000-000000000002');
RESET ROLE;
DELETE FROM public.tareas WHERE id = :'TAREA';
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
UPDATE public.gastos SET estado = 'reembolsado' WHERE id = 'f44a0000-0000-0000-0000-000000000003';
INSERT INTO r (ok, txt) SELECT estado = 'reembolsado' AND tarea_id IS NULL, 'Uno que se quedó sin tarea se paga igual' FROM public.gastos WHERE id = 'f44a0000-0000-0000-0000-000000000003';
RESET ROLE;

-- Todo como estaba.
SELECT set_config('request.jwt.claim.sub', '', false);
DELETE FROM public.gastos WHERE id::TEXT LIKE 'f44a%';
DELETE FROM public.cotizaciones WHERE id = :'COT';
DELETE FROM public.notificaciones WHERE tipo IN ('gasto_rendido', 'gasto_reembolsado');
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles SELECT * FROM roles_antes ON CONFLICT DO NOTHING;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
