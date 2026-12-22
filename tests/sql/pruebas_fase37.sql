-- Pruebas de la fase 37 (del informe a la cotización): la cotización recuerda de qué informe salió,
-- el informe la encuentra, y borrar el borrador del informe no borra la cotización. Datos inventados.
\set ON_ERROR_STOP 0
\set QUIET 1
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set CLI 'aaaaaaaa-0000-0000-0000-000000000001'
\set INF 'f3700000-0000-0000-0000-000000000001'
\set COT 'f3700000-0000-0000-0000-000000000002'
\i /tmp/supabase_fase37_informe_cotizacion.sql
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;

-- ═══ 1. La cotización nace del informe ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO public.informes_servicio (id, tipo, titulo, cliente_nombre, puntos)
VALUES (:'INF', 'levantamiento', 'Diagnóstico de prueba', 'Cliente de prueba', '[{"id":"a","nota":"tablero sin tapa","prioridad":"alta"}]');
RESET ROLE;
INSERT INTO public.cotizaciones (id, cliente_id, estado, titulo, subtotal, iva, total, items, informe_id)
VALUES (:'COT', :'CLI', 'Borrador', 'Desde el informe', 0, 0, 0, '[]', :'INF');
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT count(*) = 1, 'Desde el informe se encuentra la cotización que salió de él'
  FROM public.cotizaciones WHERE informe_id = :'INF';

-- ═══ 2. Borrar el borrador del informe deja la cotización, sin el enlace ═══
DELETE FROM public.informes_servicio WHERE id = :'INF';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT informe_id IS NULL, 'Al borrar el borrador del informe, la cotización sigue (sin el enlace)'
  FROM public.cotizaciones WHERE id = :'COT';
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'El informe se borró' FROM public.informes_servicio WHERE id = :'INF';

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
