\set ON_ERROR_STOP 0
\set QUIET 1
-- Pruebas de la fase 45 (rendir con factura): la compra nace, se corrige y se borra con el gasto; el
-- trabajo suma el neto una sola vez y a la persona se le debe el total.
-- Las pruebas de las fases 19, 20 y 25 las vuelven a correr: después van la 44 y la 45, como dicen sus archivos.
\i /tmp/supabase_fase44_gastos_informe_tarea.sql
\i /tmp/supabase_fase45_gasto_con_factura.sql
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\set COT 'f4500000-0000-0000-0000-0000000000c1'
\set G1 'f45a0000-0000-0000-0000-000000000001'
\set G2 'f45a0000-0000-0000-0000-000000000002'
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
CREATE TEMP TABLE roles_antes AS SELECT * FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'JOAQUIN', id FROM public.roles WHERE clave = 'tecnico';
INSERT INTO public.cotizaciones (id, cliente_id, estado, titulo, subtotal, iva, total)
VALUES (:'COT', 'aaaaaaaa-0000-0000-0000-000000000001', 'Aprobada', 'Trabajo de prueba', 100000, 19000, 119000);
CREATE TEMP TABLE deuda_antes AS SELECT debemos, en_fondo FROM public.fondo_cuentas(:'JOAQUIN');
CREATE OR REPLACE FUNCTION pg_temp.costo() RETURNS TEXT LANGUAGE sql AS $$
  SELECT gastos::INT || ' / ' || compras::INT FROM public.cotizacion_resultado WHERE cotizacion_id = 'f4500000-0000-0000-0000-0000000000c1' $$;

-- ═══ 1. El técnico rinde con factura y nace la compra ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO public.gastos (id, monto, fecha, categoria, cotizacion_id, boleta_path, factura)
VALUES (:'G1', 11900, '2026-12-29', 'materiales', :'COT', 'gastos/f1.pdf', '{"proveedor":"Ferretería de prueba","rut":"76.123.456-0","folio":"1234","neto":10000,"iva":1900}');
INSERT INTO public.gastos (id, monto, fecha, categoria, cotizacion_id, boleta_path) VALUES (:'G2', 5000, '2026-12-29', 'peaje', :'COT', 'gastos/b1.jpg');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(k.neto = 10000 AND k.iva = 1900 AND k.exento = 0 AND k.total = 11900 AND k.pagada AND k.folio = '1234' AND k.tipo_doc = 'factura' AND k.tipo_costo = 'material'
  AND k.cotizacion_id = :'COT' AND k.archivo_path = 'gastos/f1.pdf'), 'Un técnico rinde con factura y la compra se anota sola, pagada y con su IVA'
  FROM public.gastos g JOIN public.compras k ON k.id = g.compra_id WHERE g.id = :'G1';
INSERT INTO r (ok, txt) SELECT pg_temp.costo() = '5000 / 10000', 'El trabajo suma el neto una sola vez (gastos / compras: ' || pg_temp.costo() || ')';
INSERT INTO r (ok, txt) SELECT (c.debemos - c.en_fondo) - (a.debemos - a.en_fondo) = 16900, 'A la persona se le debe el total, con IVA' FROM public.fondo_cuentas(:'JOAQUIN') c, deuda_antes a;

-- ═══ 2. Lo que no se acepta ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
CREATE OR REPLACE FUNCTION pg_temp.no_rinde(p_factura JSONB, p_boleta TEXT, p_espera TEXT, p_txt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.gastos (monto, categoria, cotizacion_id, boleta_path, sin_boleta, factura)
  VALUES (11900, 'materiales', 'f4500000-0000-0000-0000-0000000000c1', p_boleta, p_boleta IS NULL, p_factura);
  INSERT INTO r (ok, txt) VALUES (FALSE, p_txt);
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (SQLERRM LIKE p_espera, p_txt);
END $$;
SELECT pg_temp.no_rinde('{"proveedor":"Ferretería de prueba","rut":"76123456-0","folio":"1234","neto":10000,"iva":1900}', 'gastos/x.jpg', '%ya está en Compras%', 'La misma factura no se rinde dos veces');
SELECT pg_temp.no_rinde('{"proveedor":"Ferretería de prueba","rut":"76.123.456-1","folio":"9","neto":10000,"iva":1900}', 'gastos/x.jpg', '%RUT%', 'Con un RUT malo no');
SELECT pg_temp.no_rinde('{"proveedor":"Ferretería de prueba","rut":"76.123.456-0","folio":"9","neto":11000,"iva":900}', 'gastos/x.jpg', '%no calzan%', 'Si el IVA no calza con el neto, no');
SELECT pg_temp.no_rinde('{"proveedor":"Ferretería de prueba","rut":"76.123.456-0","folio":"9","neto":10000,"iva":1900}', NULL, '%Agrega la factura%', 'Sin la foto o el archivo, no');
UPDATE public.gastos SET compra_id = NULL WHERE id = :'G1';
INSERT INTO r (ok, txt) SELECT compra_id IS NOT NULL, 'El enlace con la compra no se quita a mano' FROM public.gastos WHERE id = :'G1';
RESET ROLE;

-- ═══ 3. Quien lleva las compras no la descuadra, pero sí le pone su partida ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
DO $$ BEGIN
  UPDATE public.compras SET total = 5 WHERE folio = '1234' AND proveedor_nombre = 'Ferretería de prueba';
  INSERT INTO r (ok, txt) VALUES (FALSE, 'La compra se corrige desde el gasto');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (SQLERRM LIKE '%desde Gastos%', 'La compra se corrige desde el gasto');
END $$;
DO $$ BEGIN
  DELETE FROM public.compras WHERE folio = '1234' AND proveedor_nombre = 'Ferretería de prueba';
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Y se borra desde el gasto');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (SQLERRM LIKE '%desde Gastos%', 'Y se borra desde el gasto');
END $$;
UPDATE public.compras SET partida_id = 'p1' WHERE folio = '1234' AND proveedor_nombre = 'Ferretería de prueba';
INSERT INTO r (ok, txt) SELECT partida_id = 'p1', 'La partida sí se le cambia' FROM public.compras WHERE folio = '1234' AND proveedor_nombre = 'Ferretería de prueba';
RESET ROLE;

-- ═══ 4. Corregir y borrar el gasto ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
UPDATE public.gastos SET monto = 24100, factura = '{"proveedor":"Ferretería de prueba","rut":"76.123.456-0","folio":"1235","neto":20000,"iva":3800}' WHERE id = :'G1';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(folio = '1235' AND neto = 20000 AND iva = 3800 AND exento = 300 AND total = 24100), 'Al corregir el gasto se corrige su compra (lo que no es neto ni IVA va como exento)'
  FROM public.compras WHERE proveedor_nombre = 'Ferretería de prueba';
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
UPDATE public.gastos SET estado = 'reembolsado' WHERE id = :'G1';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT g.estado = 'reembolsado' AND k.neto = 20000, 'Se le paga a la persona y la compra sigue igual' FROM public.gastos g JOIN public.compras k ON k.id = g.compra_id WHERE g.id = :'G1';
SELECT set_config('request.jwt.claim.sub', '', false);
UPDATE public.gastos SET estado = 'rendido' WHERE id = :'G1';
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
UPDATE public.gastos SET factura = NULL WHERE id = :'G1';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT pg_temp.costo() = '29100 / 0' AND NOT EXISTS (SELECT 1 FROM public.compras WHERE proveedor_nombre = 'Ferretería de prueba'), 'Si al final era una boleta, la compra se quita y cuenta el total (' || pg_temp.costo() || ')';
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
UPDATE public.gastos SET factura = '{"proveedor":"Ferretería de prueba","rut":"76.123.456-0","folio":"1236","neto":0,"iva":0}' WHERE id = :'G1';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(tipo_doc = 'factura_exenta' AND exento = 24100), 'Una factura exenta también' FROM public.compras WHERE proveedor_nombre = 'Ferretería de prueba';
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
DELETE FROM public.gastos WHERE id = :'G1';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT NOT EXISTS (SELECT 1 FROM public.compras WHERE proveedor_nombre = 'Ferretería de prueba') AND pg_temp.costo() = '5000 / 0', 'Al borrar el gasto se va su compra';

-- Todo como estaba.
SELECT set_config('request.jwt.claim.sub', '', false);
DELETE FROM public.gastos WHERE id::TEXT LIKE 'f45a%';
DELETE FROM public.cotizaciones WHERE id = :'COT';
DELETE FROM public.notificaciones WHERE tipo IN ('gasto_rendido', 'gasto_reembolsado');
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles SELECT * FROM roles_antes ON CONFLICT DO NOTHING;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
