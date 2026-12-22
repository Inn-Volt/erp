-- Pruebas de la fase 38 (sueldo real y presupuestado, costos en un solo módulo): la meta del mes y la hora
-- promedio con los sueldos presupuestados, el costo base con los reales, la hora de cada persona (solo para
-- quien ve los sueldos), y guardar los costos de una vez sin pisar lo demás. Números inventados.
\set ON_ERROR_STOP 0
\set QUIET 1
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
-- Las pruebas de las fases 26 y 32 vuelven a correr su SQL: esta fase va de nuevo encima.
\i /tmp/supabase_fase38_sueldo_presupuestado.sql
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'JOAQUIN', id FROM public.roles WHERE clave = 'tecnico';
INSERT INTO public.roles (id, nombre, permisos) VALUES ('f3800000-0000-0000-0000-0000000000aa', 'Ve costos, no sueldos', ARRAY['cotizaciones.ver_costos']);

-- Solo cuentan las personas de esta prueba (otras pruebas dejan gente en el equipo).
UPDATE public.trabajadores SET facturable = FALSE, activo = FALSE;
-- A cuesta $1.080.000 y debería costar $1.680.000; B, sin sueldo presupuestado, vale lo real. 120 h cada uno.
INSERT INTO public.trabajadores (id, tipo, nombre, sueldo_liquido, dias_mes, horas_dia, costo_empresa_mes, liquido_presupuestado, costo_presupuestado_mes, facturable)
VALUES ('f3800000-0000-0000-0000-000000000001', 'interno', 'Persona A', 700000, 22, 9, 1080000, 1100000, 1680000, TRUE),
       ('f3800000-0000-0000-0000-000000000002', 'interno', 'Persona B', 700000, 22, 9, 1080000, NULL, NULL, TRUE);
UPDATE public.ajustes_cotizacion
   SET estructura_costos = '{"gastos":[{"nombre":"Contador","monto":240000}],"horas_facturables":120,"ventas_mensuales":5000000}'
 WHERE id = 1;

-- ═══ 1. Lo que se cotiza (presupuestado) y el costo base (real) ═══
INSERT INTO r (ok, txt) SELECT public.trabajador_costo_presupuestado(s.t) = 1680000 + 22000 AND public.trabajador_costo_mensual(s.t) = 1080000 + 22000,
  'Los otros gastos de cada día se suman al sueldo real y al presupuestado'
  FROM (SELECT jsonb_populate_record(x, '{"otros_dia":1000}'::JSONB) AS t FROM public.trabajadores x WHERE x.id = 'f3800000-0000-0000-0000-000000000001') s;
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT personas = 2 AND horas_facturables = 240 AND costo_equipo = 2760000 AND gastos_fijos = 240000 AND meta_mes = 3000000 AND tarifa_equilibrio = 12500,
  'Con los sueldos presupuestados: meta $3.000.000 y $12.500 la hora (' || meta_mes || ' / ' || tarifa_equilibrio || ')' FROM public.modelo_costos();
INSERT INTO r (ok, txt) SELECT costo_equipo = 2160000 AND meta_mes = 2400000 AND tarifa = 10000,
  'Costo base con los sueldos reales: $2.400.000 y $10.000 la hora (' || meta_mes || ' / ' || tarifa || ')' FROM public.base_real_empresa();

-- ═══ 2. La hora de cada uno: su sueldo ÷ sus horas + su parte de los gastos fijos ═══
INSERT INTO r (ok, txt) SELECT max(costo_dia) FILTER (WHERE nombre = 'Persona A') = 15000 * 9 AND max(costo_dia) FILTER (WHERE nombre = 'Persona B') = 10000 * 9,
  'Quien ve los sueldos cotiza a cada uno con su hora ($15.000 y $10.000)' FROM public.equipo_para_cotizar();
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', false);
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) VALUES (:'JOAQUIN', 'f3800000-0000-0000-0000-0000000000aa');
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT count(*) = 2 AND min(costo_dia) = 12500 * 9 AND max(costo_dia) = 12500 * 9,
  'Quien ve costos pero no sueldos recibe la hora promedio ($12.500) en los dos' FROM public.equipo_para_cotizar() WHERE facturable;
INSERT INTO r (ok, txt) SELECT count(*) = 1, 'Quien ve costos también ve el costo base de la empresa (sin sueldos)' FROM public.base_real_empresa();
DO $$ BEGIN
  PERFORM * FROM public._equipo_costos();
  INSERT INTO r (ok, txt) VALUES (FALSE, 'El costo por persona no se puede pedir directo');
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'El costo por persona no se puede pedir directo');
END $$;
DO $$ BEGIN
  PERFORM public.guardar_costos_empresa('{"valor_km":1}'::JSONB);
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Quien solo ve costos no los cambia');
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Quien solo ve costos no los cambia');
END $$;
RESET ROLE;

-- Alguien con contrato que no cobra horas ($480.000 real, $720.000 presupuestado): cuenta en la meta y se reparte en la hora de los demás.
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.trabajadores (id, tipo, nombre, sueldo_liquido, dias_mes, horas_dia, costo_empresa_mes, liquido_presupuestado, costo_presupuestado_mes, facturable)
VALUES ('f3800000-0000-0000-0000-000000000003', 'interno', 'Persona C', 400000, 22, 9, 480000, 600000, 720000, FALSE);
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT m.personas = 2 AND m.horas_facturables = 240 AND m.meta_mes = 3720000 AND m.tarifa_equilibrio = 15500 AND b.meta_mes = 2880000 AND b.tarifa = 12000,
  'El sueldo de quien no cobra horas también cuenta: $15.500 la hora y $12.000 con lo real (' || m.tarifa_equilibrio || ' / ' || b.tarifa || ')'
  FROM public.modelo_costos() m, public.base_real_empresa() b;
INSERT INTO r (ok, txt) SELECT sum(costo_dia) FILTER (WHERE nombre = 'Persona A') = 18000 * 9 AND sum(costo_dia) FILTER (WHERE nombre = 'Persona B') = 13000 * 9,
  'Y se reparte parejo: 120 h × ($18.000 + $13.000) = la meta del mes' FROM public.equipo_para_cotizar();
RESET ROLE;
DELETE FROM public.trabajadores WHERE id = 'f3800000-0000-0000-0000-000000000003';

-- ═══ 3. Guardar todo junto ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
SELECT public.guardar_costos_empresa(
  '{"operacion":[{"nombre":"Colación","monto":6000,"porPersona":true},{"nombre":"Bencina","monto":12000}],"operacion_dia":18000,"valor_km":400,"otra_cosa":1}'::JSONB,
  '{"mano_obra":25}'::JSONB);
RESET ROLE;
INSERT INTO r (ok, txt) SELECT (estructura_costos->>'valor_km')::INT = 400 AND jsonb_array_length(estructura_costos->'operacion') = 2
    AND (estructura_costos->>'horas_facturables')::INT = 120 AND jsonb_array_length(estructura_costos->'gastos') = 1 AND (estructura_costos->>'ventas_mensuales')::INT = 5000000
    AND NOT estructura_costos ? 'otra_cosa' AND (utilidad_por_tipo->>'mano_obra')::INT = 25,
  'Se guarda lo que viene y no se toca lo demás; lo que no corresponde se ignora' FROM public.ajustes_cotizacion WHERE id = 1;
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT operacion_dia = 18000, 'El día en terreno del modelo sale de lo guardado' FROM public.modelo_costos();
DO $$ DECLARE c RECORD; BEGIN
  FOR c IN SELECT * FROM (VALUES ('{"horas_facturables":0}'::JSONB, NULL::JSONB, 'Las horas al mes van entre 1 y 300'),
                                 ('{"gastos":[{"nombre":"x","monto":-1}]}', NULL, 'Un gasto negativo no se guarda'),
                                 ('{"gastos":{"a":1}}', NULL, 'Los gastos tienen que venir en una lista'),
                                 ('{}', '{"material":96}', 'La utilidad va entre 0 y 95 %')) AS v(p, u, txt) LOOP
    BEGIN
      PERFORM public.guardar_costos_empresa(c.p, c.u);
      INSERT INTO r (ok, txt) VALUES (FALSE, c.txt);
    EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, c.txt);
    END;
  END LOOP;
END $$;
DO $$ BEGIN
  UPDATE public.trabajadores SET costo_presupuestado_mes = 0 WHERE id = 'f3800000-0000-0000-0000-000000000001';
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Un costo presupuestado en cero no se guarda');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Un costo presupuestado en cero no se guarda');
END $$;
RESET ROLE;

-- ═══ 4. Un técnico no ve nada de esto; sin personas, sin dividir por cero ═══
SELECT set_config('request.jwt.claim.sub', '', false);
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'JOAQUIN', id FROM public.roles WHERE clave = 'tecnico';
DELETE FROM public.roles WHERE id = 'f3800000-0000-0000-0000-0000000000aa';
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT (SELECT count(*) FROM public.modelo_costos()) + (SELECT count(*) FROM public.base_real_empresa()) + (SELECT count(*) FROM public.equipo_para_cotizar()) = 0,
  'El técnico no ve el modelo, el costo base ni el equipo para cotizar';
RESET ROLE;
DELETE FROM public.trabajadores WHERE id IN ('f3800000-0000-0000-0000-000000000001', 'f3800000-0000-0000-0000-000000000002');
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT m.tarifa_equilibrio IS NULL AND b.tarifa IS NULL AND b.meta_mes = 240000, 'Sin personas que cobren horas: solo los gastos fijos, sin dividir por cero'
  FROM public.modelo_costos() m, public.base_real_empresa() b;
RESET ROLE;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
