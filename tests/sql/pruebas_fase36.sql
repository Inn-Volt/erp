\set ON_ERROR_STOP 0
\set QUIET 1
-- Pruebas de la fase 36 (facturación por abono): aprobar ya no crea «Por facturar» por el plan; los
-- documentos cumplen sus reglas (N° del SII, fecha, montos, exenta, nota de crédito sin pasarse);
-- solo facturación los anota y lo de OpenFactura no se toca; las facturas de antes pasan una vez.
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
-- Corre una instrucción que tiene que fallar por una regla o un permiso.
CREATE FUNCTION pg_temp.rechaza(p_sql TEXT, p_txt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  INSERT INTO r (ok, txt) VALUES (FALSE, p_txt);
EXCEPTION WHEN check_violation OR unique_violation OR foreign_key_violation OR insufficient_privilege THEN
  INSERT INTO r (ok, txt) VALUES (TRUE, p_txt);
END $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\set CLI 'aaaaaaaa-0000-0000-0000-000000000001'
\set OBRA 'f3600000-0000-0000-0000-000000000001'
\set BORR 'f3600000-0000-0000-0000-000000000002'
\set OTRA 'f3600000-0000-0000-0000-000000000003'
\i /tmp/supabase_fase36_facturacion.sql
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
CREATE TEMP TABLE roles_antes AS SELECT * FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'JOAQUIN', id FROM public.roles WHERE clave = 'tecnico';
UPDATE public.ajustes_cotizacion SET facturacion_activa = TRUE, cobros_por_plan = FALSE WHERE id = 1;
CREATE TEMP TABLE auditoria_antes AS SELECT count(*) AS n FROM public.auditoria WHERE tabla = 'documentos_venta';

-- ═══ 1. Por abono: aprobar no crea «Por facturar» por el plan ni avisa ═══
DELETE FROM public.notificaciones WHERE tipo = 'por_facturar';
INSERT INTO public.cotizaciones (id, cliente_id, estado, titulo, subtotal, iva, total, items, plan_cobro)
VALUES (:'OBRA', :'CLI', 'Borrador', 'Obra fase 36', 1000000, 190000, 1190000, '[]',
        '[{"nombre":"Anticipo","porcentaje":50,"cuando":"aprobar"},{"nombre":"Saldo","porcentaje":50,"cuando":"terminar"}]'),
       (:'OTRA', :'CLI', 'Borrador', 'Otra obra', 100000, 19000, 119000, '[]', NULL),
       (:'BORR', :'CLI', 'Borrador', 'Sin aprobar', 100000, 19000, 119000, '[]', NULL);
UPDATE public.cotizaciones SET estado = 'Enviada', enviada_at = NOW() WHERE id IN (:'OBRA', :'OTRA');
UPDATE public.cotizaciones SET estado = 'Aprobada' WHERE id IN (:'OBRA', :'OTRA');
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Con la facturación por abono, aprobar no crea el anticipo en «Por facturar»'
  FROM public.por_facturar WHERE cotizacion_id = :'OBRA';
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Y no avisa «Por facturar»' FROM public.notificaciones WHERE tipo = 'por_facturar';

-- ═══ 2. Facturación anota lo emitido en el SII ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, glosa)
VALUES (:'OBRA', 33, ' 501 ', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 500000, 95000, 595000, 'Abono 1 · IV Obra fase 36');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT folio = '501' AND origen = 'sii' AND created_by = :'CESAR' AND cliente_id = :'CLI',
  'Se anota la factura 501: el N° sin espacios, quién la anotó y el cliente del trabajo' FROM public.documentos_venta WHERE tipo = 33 AND folio = '501';

-- ═══ 3. Reglas del documento ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total)
  VALUES ('f3600000-0000-0000-0000-000000000001', 33, 'F-12', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100, 19, 119)$q$, 'El N° son solo números');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total)
  VALUES ('f3600000-0000-0000-0000-000000000001', 33, '601', (NOW() AT TIME ZONE 'America/Santiago')::DATE + 1, 100, 19, 119)$q$, 'La fecha no puede ser futura');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total)
  VALUES ('f3600000-0000-0000-0000-000000000001', 33, '602', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100, 19, 120)$q$, 'Los montos tienen que cuadrar (neto + exento + IVA = total)');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, exento, iva, total)
  VALUES ('f3600000-0000-0000-0000-000000000001', 34, '603', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100, 19, 119)$q$, 'Una factura exenta no lleva IVA');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, exento, total)
  VALUES ('f3600000-0000-0000-0000-000000000001', 39, '604', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 119, 119)$q$, 'Una boleta afecta lleva neto');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total)
  VALUES ('f3600000-0000-0000-0000-000000000001', 33, '501', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100, 19, 119)$q$, 'No se repite el N° de una factura');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total)
  VALUES ('f3600000-0000-0000-0000-000000000002', 33, '605', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100, 19, 119)$q$, 'Se factura un trabajo aprobado');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, origen)
  VALUES ('f3600000-0000-0000-0000-000000000001', 33, '606', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100, 19, 119, 'openfactura')$q$, 'A mano no se anota como emitido por OpenFactura');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, referencia_id, cod_ref)
  VALUES ('f3600000-0000-0000-0000-000000000001', 33, '607', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100, 19, 119,
          (SELECT id FROM public.documentos_venta WHERE tipo = 33 AND folio = '501'), 1)$q$, 'Solo la nota de crédito hace referencia a otro documento');
INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, exento, total) VALUES (:'OBRA', 34, '502', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 50000, 50000);
INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total) VALUES (:'OTRA', 39, '7', (NOW() AT TIME ZONE 'America/Santiago')::DATE - 5, 100000, 19000, 119000);
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = 3, 'Quedan la factura, la exenta y la boleta' FROM public.documentos_venta WHERE cotizacion_id IN (:'OBRA', :'OTRA');

-- ═══ 4. Nota de crédito: contra un documento del mismo trabajo, sin pasarse ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, cod_ref)
  VALUES ('f3600000-0000-0000-0000-000000000001', 61, '9', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100, 19, 119, 1)$q$, 'La nota de crédito va contra un documento');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, referencia_id)
  VALUES ('f3600000-0000-0000-0000-000000000001', 61, '9', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100, 19, 119,
          (SELECT id FROM public.documentos_venta WHERE tipo = 33 AND folio = '501'))$q$, 'La nota de crédito dice si anula o corrige');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, referencia_id, cod_ref)
  VALUES ('f3600000-0000-0000-0000-000000000001', 61, '9', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 600000, 114000, 714000,
          (SELECT id FROM public.documentos_venta WHERE tipo = 33 AND folio = '501'), 3)$q$, 'No es mayor que el documento ($714.000 de $595.000)');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, referencia_id, cod_ref)
  VALUES ('f3600000-0000-0000-0000-000000000001', 61, '9', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100000, 19000, 119000,
          (SELECT id FROM public.documentos_venta WHERE tipo = 39 AND folio = '7'), 1)$q$, 'No corrige un documento de otro trabajo');
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, referencia_id, cod_ref)
  VALUES ('f3600000-0000-0000-0000-000000000003', 61, '9', (NOW() AT TIME ZONE 'America/Santiago')::DATE - 6, 100000, 19000, 119000,
          (SELECT id FROM public.documentos_venta WHERE tipo = 39 AND folio = '7'), 1)$q$, 'No es anterior al documento que corrige');
INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, referencia_id, cod_ref)
VALUES (:'OBRA', 61, '9', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 168067, 31933, 200000,
        (SELECT id FROM public.documentos_venta WHERE tipo = 33 AND folio = '501'), 3);
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, referencia_id, cod_ref)
  VALUES ('f3600000-0000-0000-0000-000000000001', 61, '10', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 336135, 63865, 400000,
          (SELECT id FROM public.documentos_venta WHERE tipo = 33 AND folio = '501'), 3)$q$, 'Dos notas no pasan de lo que queda ($400.000 de $395.000)');
SELECT pg_temp.rechaza($q$UPDATE public.documentos_venta SET total = 600000, neto = 504202, iva = 95798 WHERE tipo = 61 AND folio = '9'$q$,
  'Corregir la nota tampoco la deja mayor que el documento');
SELECT pg_temp.rechaza($q$DELETE FROM public.documentos_venta WHERE tipo = 33 AND folio = '501'$q$, 'No se borra un documento que tiene nota de crédito');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT sum(CASE WHEN tipo = 61 THEN -total ELSE total END) = 445000, 'Lo facturado del trabajo: $595.000 + $50.000 − $200.000 = $445.000'
  FROM public.documentos_venta WHERE cotizacion_id = :'OBRA';

-- ═══ 5. Permisos: el técnico no ve ni anota; lo de OpenFactura no se corrige ni se borra ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'El técnico no ve los documentos' FROM public.documentos_venta;
SELECT pg_temp.rechaza($q$INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total)
  VALUES ('f3600000-0000-0000-0000-000000000001', 33, '700', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100, 19, 119)$q$, 'El técnico no anota documentos');
SELECT pg_temp.rechaza($q$INSERT INTO storage.objects (bucket_id, name) VALUES ('dte', 'sii/2026/de-joaquin.pdf')$q$, 'El técnico no sube PDF de documentos');
RESET ROLE;
-- Lo emitido con OpenFactura lo anota el servidor (sin RLS).
INSERT INTO public.documentos_venta (cotizacion_id, tipo, folio, fecha, neto, iva, total, origen, created_by)
VALUES (:'OBRA', 33, '503', (NOW() AT TIME ZONE 'America/Santiago')::DATE, 100000, 19000, 119000, 'openfactura', :'CESAR');
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
UPDATE public.documentos_venta SET folio = '599' WHERE tipo = 33 AND folio = '503';
DELETE FROM public.documentos_venta WHERE tipo = 33 AND folio = '503';
UPDATE public.documentos_venta SET origen = 'openfactura', folio = '512' WHERE tipo = 34 AND folio = '502';
INSERT INTO storage.objects (bucket_id, name) VALUES ('dte', 'sii/2026/factura-501.pdf');
SELECT pg_temp.rechaza($q$INSERT INTO storage.objects (bucket_id, name) VALUES ('dte', '2026/33-503.pdf')$q$, 'A mano, el PDF solo va a la carpeta «sii»');
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(origen = 'openfactura'), 'Lo de OpenFactura no se corrige ni se borra desde la app'
  FROM public.documentos_venta WHERE tipo = 33 AND folio = '503';
INSERT INTO r (ok, txt) SELECT origen = 'sii', 'Corregir un documento no cambia su origen (y sí su N°)' FROM public.documentos_venta WHERE tipo = 34 AND folio = '512';
INSERT INTO r (ok, txt) SELECT count(*) = 1, 'Facturación sube el PDF de lo emitido en el SII' FROM storage.objects WHERE bucket_id = 'dte' AND name = 'sii/2026/factura-501.pdf';
INSERT INTO r (ok, txt) SELECT (SELECT count(*) FROM public.auditoria WHERE tabla = 'documentos_venta') > n, 'Los documentos quedan en la auditoría' FROM auditoria_antes;

-- ═══ 6. Las facturas de «Por facturar» pasan una vez (dos cobros con la misma factura, un documento) ═══
UPDATE public.ajustes_cotizacion SET cobros_por_plan = TRUE WHERE id = 1;
INSERT INTO public.por_facturar (cotizacion_id, cliente_id, descripcion, monto, hito, etapa, numero_factura, fecha_factura)
VALUES (:'OTRA', :'CLI', 'Antes · Anticipo', 59500, 'Anticipo', 'facturado', '3601', '2026-10-01'),
       (:'OTRA', :'CLI', 'Antes · Saldo', 59500, 'Saldo', 'facturado', '3601', '2026-10-15');
UPDATE public.ajustes_cotizacion SET cobros_por_plan = FALSE WHERE id = 1;
\i /tmp/supabase_fase36_facturacion.sql
\i /tmp/supabase_fase36_facturacion.sql
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND sum(total) = 119000 AND sum(neto) = 100000 AND sum(iva) = 19000 AND min(fecha) = '2026-10-01' AND bool_and(origen = 'anterior'),
  'Dos cobros con la factura 3601 pasan como un documento de $119.000 (neto e IVA de su cotización), una sola vez'
  FROM public.documentos_venta WHERE tipo = 33 AND folio = '3601';
INSERT INTO r (ok, txt) SELECT (SELECT COALESCE(sum(total), 0) FROM public.documentos_venta WHERE origen = 'anterior')
  = (SELECT COALESCE(sum(round(monto)), 0) FROM public.por_facturar WHERE etapa = 'facturado' AND round(COALESCE(monto, 0)) > 0),
  'Todo lo facturado en «Por facturar» quedó en los documentos' FROM (SELECT 1) x;

-- Todo como estaba.
SELECT set_config('request.jwt.claim.sub', '', false);
DELETE FROM storage.objects WHERE bucket_id = 'dte' AND name LIKE 'sii/2026/%';
DELETE FROM public.documentos_venta WHERE tipo = 61 AND cotizacion_id IN (:'OBRA', :'OTRA');
DELETE FROM public.documentos_venta WHERE cotizacion_id IN (:'OBRA', :'OTRA');
UPDATE public.ajustes_cotizacion SET facturacion_activa = FALSE, cobros_por_plan = FALSE WHERE id = 1;
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles SELECT * FROM roles_antes ON CONFLICT DO NOTHING;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
