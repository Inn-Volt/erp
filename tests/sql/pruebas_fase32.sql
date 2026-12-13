-- Pruebas de la fase 32 (remuneraciones y gastos fijos en UF): el costo del día y del mes con el
-- costo de la calculadora (y descontando vacaciones), que las fichas de antes no cambian, quién
-- guarda los valores legales y los gastos fijos en UF en el modelo. Números inventados.
\set ON_ERROR_STOP 0
\set QUIET 1
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
-- Las pruebas de la fase 26 vuelven a correr su SQL: esta fase va de nuevo encima.
\i /tmp/supabase_fase32_remuneraciones.sql
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'JOAQUIN', id FROM public.roles WHERE clave = 'tecnico';

UPDATE public.trabajadores SET facturable = FALSE;
-- Sueldo mínimo con gratificación legal, AFP Uno, Fonasa, indefinido: costo de la empresa $739.201 (tests/unit/remuneraciones.test.ts).
INSERT INTO public.trabajadores (id, tipo, nombre, sueldo_liquido, afp_pct, salud_pct, cesantia_pct, aportes_pct, dias_mes, horas_dia,
                                 otros_dia, remuneracion, costo_empresa_mes, facturable)
VALUES ('f3200000-0000-0000-0000-000000000001', 'interno', 'Maestro con calculadora', 566976, 10.46, 7, 0.6, 6.83, 22, 9,
        2000, '{"modo":"minimo","gratificacion":"legal","afp":"Uno","salud":"fonasa","contrato":"indefinido"}', 739201, TRUE),
       ('f3200000-0000-0000-0000-000000000002', 'interno', 'Ayudante de antes', 728100, 11.5, 7, 0.6, 5, 22, 9,
        0, NULL, NULL, FALSE);
UPDATE public.trabajadores SET colacion_dia = 3000, movilizacion_dia = 2000 WHERE id = 'f3200000-0000-0000-0000-000000000002';

-- ═══ 1. Costo del día y del mes ═══
INSERT INTO r (ok, txt) SELECT public.trabajador_costo_dia(t) = 35600 AND public.trabajador_costo_mensual(t) = 783201,
  'Con calculadora: día = $739.201 ÷ 22 + $2.000 = $35.600; mes = $739.201 + $2.000 × 22 (' || public.trabajador_costo_dia(t) || ')'
  FROM public.trabajadores t WHERE id = 'f3200000-0000-0000-0000-000000000001';
UPDATE public.trabajadores SET descuenta_vacaciones = TRUE WHERE id = 'f3200000-0000-0000-0000-000000000001';
INSERT INTO r (ok, txt) SELECT public.trabajador_costo_dia(t) = 37624 AND public.trabajador_costo_mensual(t) = 783201,
  'Descontando vacaciones: el día se reparte en 20,75 días ($37.624); el mes no cambia (' || public.trabajador_costo_dia(t) || ')'
  FROM public.trabajadores t WHERE id = 'f3200000-0000-0000-0000-000000000001';
INSERT INTO r (ok, txt) SELECT public.trabajador_costo_dia(t) = 47955,
  'Ficha de antes (sin calculadora): el mismo costo del día que en la fase 20 ($47.955)'
  FROM public.trabajadores t WHERE id = 'f3200000-0000-0000-0000-000000000002';

-- ═══ 2. Valores legales ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
SELECT public.guardar_parametros_remuneraciones('{"vigencia":"2027-01","uf":41500,"utm":73000,"sueldo_minimo":560000}'::JSONB);
INSERT INTO r (ok, txt) SELECT (public.parametros_remuneraciones()->>'utm')::NUMERIC = 73000, 'Quien ve los sueldos guarda los valores legales y se leen';
DO $$ BEGIN
  PERFORM public.guardar_parametros_remuneraciones('{"uf":41500,"utm":73000,"sueldo_minimo":560000}'::JSONB);
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Sin el mes, no se guardan');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Sin el mes, no se guardan');
END $$;
DO $$ BEGIN
  PERFORM public.guardar_parametros_remuneraciones('{"vigencia":"2027-01","uf":0,"utm":73000,"sueldo_minimo":560000}'::JSONB);
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Con UF en cero, no se guardan');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Con UF en cero, no se guardan');
END $$;
RESET ROLE;
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public.guardar_parametros_remuneraciones('{"vigencia":"2027-02","uf":1,"utm":1,"sueldo_minimo":1}'::JSONB);
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Un técnico no cambia los valores legales');
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Un técnico no cambia los valores legales');
END $$;
INSERT INTO r (ok, txt) SELECT (public.parametros_remuneraciones()->>'vigencia') = '2027-01', 'Un técnico sí puede leerlos (son públicos)';
-- Las fichas siguen protegidas: el técnico no ve el costo guardado.
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Un técnico no ve las fichas con sueldos' FROM public.trabajadores WHERE costo_empresa_mes IS NOT NULL;
RESET ROLE;

-- ═══ 3. Gastos fijos en UF ═══
INSERT INTO public.hh_indicadores (fecha, uf, usd, fuente) VALUES ('2099-01-01', 40000, 900, 'manual') ON CONFLICT (fecha) DO UPDATE SET uf = 40000;
UPDATE public.ajustes_cotizacion
   SET estructura_costos = '{"gastos":[{"nombre":"Arriendo bodega","monto":10,"moneda":"UF"},{"nombre":"Contador","monto":150000}],"horas_facturables":120}'
 WHERE id = 1;
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT gastos_fijos = 550000 AND personas = 1 AND costo_equipo = 783201 AND meta_mes = 1333201,
  'Modelo: 10 UF × $40.000 + $150.000 = $550.000 de fijos, más el equipo con calculadora (' || gastos_fijos || ' / ' || costo_equipo || ')'
  FROM public.modelo_costos();
RESET ROLE;
DELETE FROM public.hh_indicadores WHERE fecha = '2099-01-01';
DELETE FROM public.trabajadores WHERE id IN ('f3200000-0000-0000-0000-000000000001', 'f3200000-0000-0000-0000-000000000002');

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
