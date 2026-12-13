-- Pruebas de la fase 26 (costos de la empresa): el ejemplo de referencia (2 socios con líquido
-- $1.000.000 y $400.000 de gastos fijos → meta $2.995.798, equilibrio $12.482/h), el costo del día
-- para cotizar sin sueldos, los parámetros y quién puede ver el modelo. Números inventados.
\set ON_ERROR_STOP 0
\set QUIET 1
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\i /tmp/supabase_fase26_costos_empresa.sql
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'JOAQUIN', id FROM public.roles WHERE clave = 'tecnico';

-- Nadie más es facturable (otras pruebas dejan personas en el equipo).
UPDATE public.trabajadores SET facturable = FALSE;
INSERT INTO public.trabajadores (id, tipo, nombre, sueldo_liquido, afp_pct, salud_pct, cesantia_pct, otros_descuentos, aportes_pct, dias_mes, horas_dia, facturable)
VALUES ('f2600000-0000-0000-0000-000000000001', 'interno', 'Socio A', 1000000, 11.5, 7, 0.6, 0, 5, 22, 9, TRUE),
       ('f2600000-0000-0000-0000-000000000002', 'interno', 'Socio B', 1000000, 11.5, 7, 0.6, 0, 5, 22, 9, TRUE),
       ('f2600000-0000-0000-0000-000000000003', 'interno', 'Administrativa', 700000, 11.5, 7, 0.6, 0, 5, 22, 9, FALSE);
INSERT INTO public.trabajadores (id, tipo, nombre, valor_jornada, honorarios)
VALUES ('f2600000-0000-0000-0000-000000000004', 'externo', 'Ayudante externo', 100000, TRUE);
UPDATE public.ajustes_cotizacion
   SET estructura_costos = '{"gastos":[{"nombre":"Contador","monto":150000},{"nombre":"Celulares y software","monto":250000}],"ventas_mensuales":0,"ganancia_deseada":10}'
 WHERE id = 1;

-- ═══ 1. El ejemplo de referencia ═══
INSERT INTO r (ok, txt) SELECT public.trabajador_costo_mensual(t) = 1297899, 'Costo mensual de un socio: $1.297.899'
  FROM public.trabajadores t WHERE id = 'f2600000-0000-0000-0000-000000000001';
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
SELECT public.guardar_parametros_costos(120, 30000);
INSERT INTO r (ok, txt) SELECT personas = 2 AND horas_facturables = 240 AND costo_equipo = 2595798 AND gastos_fijos = 400000
    AND meta_mes = 2995798 AND tarifa_equilibrio = 12482 AND operacion_dia = 30000,
  'Modelo: meta $2.995.798 y equilibrio $12.482/h (' || meta_mes || ' / ' || tarifa_equilibrio || ')' FROM public.modelo_costos();
-- Un socio con sus propias horas (80): cambian las horas del equipo y la tarifa.
UPDATE public.trabajadores SET horas_facturables_mes = 80 WHERE id = 'f2600000-0000-0000-0000-000000000002';
INSERT INTO r (ok, txt) SELECT horas_facturables = 200 AND tarifa_equilibrio = round(2995798 / 200.0), 'Las horas propias de cada uno mandan (200 h)'
  FROM public.modelo_costos();
UPDATE public.trabajadores SET horas_facturables_mes = NULL WHERE id = 'f2600000-0000-0000-0000-000000000002';

-- ═══ 2. El costo del día para cotizar, sin sueldos ═══
INSERT INTO r (ok, txt) SELECT
    max(costo_dia) FILTER (WHERE nombre = 'Socio A') = 12482 * 9
    AND max(costo_dia) FILTER (WHERE nombre = 'Ayudante externo') = round(100000 / (1 - 0.1525))
    AND max(costo_dia) FILTER (WHERE nombre = 'Administrativa') = (SELECT public.trabajador_costo_dia(t) FROM public.trabajadores t WHERE t.id = 'f2600000-0000-0000-0000-000000000003'),
  'Cuadrilla: lo propio a equilibrio × horas del día; el externo con su retención; el resto, su costo real'
  FROM public.equipo_para_cotizar();
RESET ROLE;

-- ═══ 3. Parámetros: se guardan sin borrar los gastos fijos, y con reglas ═══
INSERT INTO r (ok, txt) SELECT (estructura_costos->>'horas_facturables')::NUMERIC = 120 AND jsonb_array_length(estructura_costos->'gastos') = 2,
  'Los parámetros se guardan dentro de estructura_costos sin borrar los gastos fijos' FROM public.ajustes_cotizacion WHERE id = 1;
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public.guardar_parametros_costos(0, 30000);
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Las horas facturables van entre 1 y 300');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Las horas facturables van entre 1 y 300');
END $$;
RESET ROLE;

-- ═══ 4. Quien no ve costos no ve el modelo ni los sueldos ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'El técnico no ve el modelo de costos' FROM public.modelo_costos();
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'El técnico no ve el costo del equipo para cotizar' FROM public.equipo_para_cotizar();
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'El técnico no lee las fichas con sueldos' FROM public.trabajadores WHERE facturable;
DO $$ BEGIN
  PERFORM public.guardar_parametros_costos(100, 30000);
  INSERT INTO r (ok, txt) VALUES (FALSE, 'El técnico no cambia los parámetros');
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'El técnico no cambia los parámetros');
END $$;
RESET ROLE;

-- Sin personas facturables: sin dividir por cero.
UPDATE public.trabajadores SET facturable = FALSE;
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT personas = 0 AND tarifa_equilibrio IS NULL AND meta_mes = 400000, 'Sin facturables: la tarifa queda vacía (sin dividir por cero)'
  FROM public.modelo_costos();
RESET ROLE;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
