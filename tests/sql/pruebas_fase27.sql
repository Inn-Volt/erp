-- Pruebas de la fase 27 (márgenes por proyecto): la cotización guarda su utilidad y su tipo de
-- trabajo, una copia los conserva y los valores raros no entran.
\set ON_ERROR_STOP 0
\set QUIET 1
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
\set CLI 'aaaaaaaa-0000-0000-0000-000000000001'
\set COT 'f2700000-0000-0000-0000-000000000001'
\i /tmp/supabase_fase27_margenes_proyecto.sql
SELECT set_config('request.jwt.claim.sub', '', false);

INSERT INTO public.cotizaciones (id, cliente_id, estado, titulo, total, items, utilidades, tipo_trabajo)
VALUES (:'COT', :'CLI', 'Borrador', 'Con margen propio', 1000000, '[]', '{"material":18,"mano_obra":40,"servicio":30,"operacion":0}', 'Solar');
INSERT INTO r (ok, txt) SELECT (utilidades->>'material')::NUMERIC = 18 AND tipo_trabajo = 'Solar', 'La cotización guarda su utilidad por tipo y su tipo de trabajo'
  FROM public.cotizaciones WHERE id = :'COT';

DO $$ BEGIN
  UPDATE public.cotizaciones SET utilidades = '[1,2]' WHERE id = 'f2700000-0000-0000-0000-000000000001';
  INSERT INTO r (ok, txt) VALUES (FALSE, 'La utilidad del proyecto es un objeto por tipo');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'La utilidad del proyecto es un objeto por tipo');
END $$;
DO $$ BEGIN
  UPDATE public.cotizaciones SET tipo_trabajo = '   ' WHERE id = 'f2700000-0000-0000-0000-000000000001';
  INSERT INTO r (ok, txt) VALUES (FALSE, 'El tipo de trabajo no puede quedar en blanco');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'El tipo de trabajo no puede quedar en blanco');
END $$;

-- Lo que propone una cotización nueva: la utilidad del último trabajo con el cliente.
INSERT INTO r (ok, txt) SELECT (utilidades->>'mano_obra')::NUMERIC = 40, 'El último trabajo con el cliente trae su utilidad'
  FROM (SELECT utilidades FROM public.cotizaciones WHERE cliente_id = :'CLI' AND utilidades IS NOT NULL ORDER BY created_at DESC LIMIT 1) x;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
