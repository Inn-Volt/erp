\set ON_ERROR_STOP 0
\set QUIET 1
-- Pruebas de la fase 41 (finanzas): los pagos y los planes cumplen sus reglas, solo los ve y los anota quien
-- ve los sueldos, no quedan en la auditoría, y los ajustes de impuestos se ponen una sola vez.
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
CREATE FUNCTION pg_temp.rechaza(p_sql TEXT, p_txt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  INSERT INTO r (ok, txt) VALUES (FALSE, p_txt);
EXCEPTION WHEN check_violation OR foreign_key_violation OR insufficient_privilege THEN
  INSERT INTO r (ok, txt) VALUES (TRUE, p_txt);
END $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\set ANA 'f4100000-0000-0000-0000-000000000001'
\set COMPRA 'f4100000-0000-0000-0000-000000000002'
SELECT set_config('request.jwt.claim.sub', '', false);
CREATE TEMP TABLE ajustes_antes AS SELECT ppm_pct, tasa_renta_pct, contabilidad_desde FROM public.ajustes_cotizacion WHERE id = 1;

-- ═══ 1. Las tasas: se ponen una vez y volver a correr el archivo no las pisa ═══
INSERT INTO r (ok, txt) SELECT tasa_renta_pct = 12.5 AND ppm_pct = 0.125 AND contabilidad_desde = DATE '2026-12-01', 'Parte con 12,5 % de impuesto anual, 0,125 % de PPM y desde diciembre de 2026' FROM public.ajustes_cotizacion WHERE id = 1;
UPDATE public.ajustes_cotizacion SET ppm_pct = 0, tasa_renta_pct = 15 WHERE id = 1;
\i /tmp/supabase_fase41_finanzas.sql
INSERT INTO r (ok, txt) SELECT tasa_renta_pct = 15 AND ppm_pct = 0, 'Volver a correr la fase no cambia las tasas elegidas' FROM public.ajustes_cotizacion WHERE id = 1;

INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
CREATE TEMP TABLE roles_antes AS SELECT * FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.roles (id, clave, nombre, permisos) VALUES ('f4100000-0000-0000-0000-0000000000aa', 'f41_compras', 'Solo compras', ARRAY['compras.ver','compras.gestionar','facturacion.gestionar','auditoria.ver']);
INSERT INTO public.usuario_roles (usuario_id, rol_id) VALUES (:'JOAQUIN', 'f4100000-0000-0000-0000-0000000000aa');
INSERT INTO public.trabajadores (id, tipo, nombre, sueldo_liquido) VALUES (:'ANA', 'interno', 'Ana Prueba', 500000);
INSERT INTO public.compras (id, fecha, tipo_doc, folio, proveedor_nombre, neto, iva, total) VALUES (:'COMPRA', CURRENT_DATE, 'factura', '4101', 'Compañía de prueba', 20000, 3800, 23800);

-- ═══ 2. Lo que se anota ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO public.movimientos_empresa (tipo, periodo, monto, trabajador_id) VALUES ('sueldo', CURRENT_DATE, 500000, :'ANA');
INSERT INTO r (ok, txt) SELECT periodo = date_trunc('month', CURRENT_DATE)::DATE AND fecha IS NOT NULL AND concepto = 'Ana Prueba' AND created_by = :'CESAR' AND completo,
  'El sueldo queda en el primer día de su mes, con fecha, el nombre de la persona y quién lo anotó' FROM public.movimientos_empresa WHERE trabajador_id = :'ANA';
INSERT INTO public.movimientos_empresa (tipo, periodo, monto) VALUES ('previred', '2026-12-15', 0), ('impuesto', '2026-12-01', 450809);
INSERT INTO r (ok, txt) SELECT count(*) = 2, 'Previred e impuestos no necesitan nombre, y Previred puede quedar en cero (no va este mes)' FROM public.movimientos_empresa WHERE tipo IN ('previred','impuesto');
INSERT INTO public.movimientos_empresa (tipo, estado, periodo, fecha, monto, con_iva, concepto) VALUES ('venta', 'previsto', '2027-03-20', '2027-03-20', 3570000, TRUE, 'Obra de prueba');
INSERT INTO r (ok, txt) SELECT con_iva AND periodo = '2027-03-01' AND fecha = '2027-03-20', 'Un plan sí puede tener fecha futura' FROM public.movimientos_empresa WHERE tipo = 'venta';
INSERT INTO public.movimientos_empresa (tipo, periodo, monto, con_iva, concepto) VALUES ('retiro', CURRENT_DATE, 10000, TRUE, 'Ana Prueba');
INSERT INTO r (ok, txt) SELECT NOT con_iva, 'Solo las ventas y las compras previstas llevan IVA' FROM public.movimientos_empresa WHERE tipo = 'retiro';
INSERT INTO public.movimientos_empresa (tipo, periodo, monto, concepto, compra_id) VALUES ('gasto_fijo', CURRENT_DATE, 23800, 'Internet', :'COMPRA');

SELECT pg_temp.rechaza($$INSERT INTO public.movimientos_empresa (tipo, periodo, monto) VALUES ('sueldo', CURRENT_DATE, 1000)$$, 'Un sueldo sin persona no se guarda');
SELECT pg_temp.rechaza($$INSERT INTO public.movimientos_empresa (tipo, periodo, monto, concepto) VALUES ('otro', CURRENT_DATE, 0, 'Nada')$$, 'Un pago en cero no se guarda');
SELECT pg_temp.rechaza($$INSERT INTO public.movimientos_empresa (tipo, periodo, monto, concepto) VALUES ('otro', CURRENT_DATE, -5, 'Negativo')$$, 'Ni uno negativo');
SELECT pg_temp.rechaza($$INSERT INTO public.movimientos_empresa (tipo, periodo, fecha, monto, concepto) VALUES ('otro', CURRENT_DATE, CURRENT_DATE + 5, 1000, 'Futuro')$$, 'Lo pagado no puede tener fecha futura');
SELECT pg_temp.rechaza($$INSERT INTO public.movimientos_empresa (tipo, periodo, monto, concepto) VALUES ('venta', CURRENT_DATE, 1000, 'Obra')$$, 'Una venta hecha se anota en Cobranza, no aquí');
SELECT pg_temp.rechaza($$INSERT INTO public.movimientos_empresa (tipo, estado, periodo, monto) VALUES ('previred', 'previsto', CURRENT_DATE, 1000)$$, 'Previred no se planifica: se calcula solo');
SELECT pg_temp.rechaza($$INSERT INTO public.movimientos_empresa (tipo, periodo, monto, concepto, compra_id) VALUES ('otro', CURRENT_DATE, 1000, 'X', 'f4100000-0000-0000-0000-000000000002')$$, 'Solo un gasto fijo se enlaza con su compra');

-- ═══ 3. Los ajustes de impuestos ═══
SELECT public.guardar_ajustes_finanzas(0.25, 12.5, '2027-01-18');
INSERT INTO r (ok, txt) SELECT ppm_pct = 0.25 AND tasa_renta_pct = 12.5 AND contabilidad_desde = '2027-01-01', 'Se guardan el PPM, el impuesto anual y desde qué mes' FROM public.ajustes_cotizacion WHERE id = 1;
SELECT pg_temp.rechaza($$SELECT public.guardar_ajustes_finanzas(8, 12.5, '2027-01-01')$$, 'Un PPM de 8 % no se guarda');
SELECT pg_temp.rechaza($$SELECT public.guardar_ajustes_finanzas(0.25, NULL, '2027-01-01')$$, 'Ni un impuesto anual vacío');
RESET ROLE;

-- ═══ 4. Quién lo ve ═══
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Los pagos no quedan en la auditoría (ahí se verían los sueldos)' FROM public.auditoria WHERE tabla = 'movimientos_empresa';
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Quien solo ve compras y facturación no ve los pagos' FROM public.movimientos_empresa;
SELECT pg_temp.rechaza($$INSERT INTO public.movimientos_empresa (tipo, periodo, monto, concepto) VALUES ('otro', CURRENT_DATE, 1000, 'X')$$, 'Ni puede anotarlos');
SELECT pg_temp.rechaza($$SELECT public.guardar_ajustes_finanzas(0.25, 12.5, '2027-01-01')$$, 'Ni cambiar los impuestos');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT NOT has_table_privilege('anon', 'public.movimientos_empresa', 'SELECT'), 'Sin sesión no se puede leer';

-- ═══ 5. Al borrar la ficha o la compra ═══
SELECT set_config('request.jwt.claim.sub', '', false);
DELETE FROM public.trabajadores WHERE id = :'ANA';
INSERT INTO r (ok, txt) SELECT count(*) = 1, 'Si se borra la ficha, el sueldo pagado sigue con su nombre' FROM public.movimientos_empresa WHERE tipo = 'sueldo' AND trabajador_id IS NULL AND concepto = 'Ana Prueba';
DELETE FROM public.compras WHERE id = :'COMPRA';
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Si se borra la compra, el gasto fijo vuelve a quedar por pagar' FROM public.movimientos_empresa WHERE tipo = 'gasto_fijo';

-- Todo como estaba.
DELETE FROM public.movimientos_empresa;
UPDATE public.ajustes_cotizacion a SET ppm_pct = b.ppm_pct, tasa_renta_pct = b.tasa_renta_pct, contabilidad_desde = b.contabilidad_desde FROM ajustes_antes b WHERE a.id = 1;
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
DELETE FROM public.roles WHERE id = 'f4100000-0000-0000-0000-0000000000aa';
INSERT INTO public.usuario_roles SELECT * FROM roles_antes ON CONFLICT DO NOTHING;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
