-- Pruebas de la fase 33 (una sola empresa emisora): con dos emisoras queda la que usan las
-- cotizaciones, las cotizaciones y las cuentas pasan a ella, toma la cuenta bancaria que le falta,
-- quedan los datos de INNVOLT SpA y no se puede crear otra. Datos de prueba inventados.
\set ON_ERROR_STOP 0
\set QUIET 1
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
\set CESAR '11111111-1111-1111-1111-111111111111'
SELECT set_config('request.jwt.claim.sub', '', false);

-- Dos emisoras: la del esquema (A, con cuenta bancaria) y una copia (B, sin cuenta) que usa una cotización.
DROP INDEX IF EXISTS public.empresas_una_sola;
DELETE FROM public.empresas WHERE id <> (SELECT id FROM public.empresas ORDER BY created_at, id LIMIT 1);
UPDATE public.empresas SET nombre = 'Empresa A', rut = '11.111.111-1', banco = 'Banco de Prueba', tipo_cuenta = 'Cuenta corriente',
       cuenta_bancaria = '000111222', logo_url = NULL;
INSERT INTO public.empresas (id, nombre, rut, telefono, created_at)
VALUES ('e3300000-0000-0000-0000-00000000000b', 'Empresa B', '11.111.111-1', '+56 9 0000 0000', NOW() + INTERVAL '1 minute');
INSERT INTO public.cotizaciones (id, cliente_id, estado, total, empresa_id)
VALUES ('c3300000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Enviada', 100000, 'e3300000-0000-0000-0000-00000000000b');
UPDATE public.profiles SET empresa_id = (SELECT id FROM public.empresas WHERE nombre = 'Empresa A') WHERE id = :'CESAR';
INSERT INTO public.configuracion_empresa (nombre, rut) SELECT 'Antigua', '11.111.111-1' WHERE NOT EXISTS (SELECT 1 FROM public.configuracion_empresa);

\i /tmp/supabase_fase33_empresa_unica.sql

-- ═══ 1. Una sola, la que usan las cotizaciones ═══
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(id = 'e3300000-0000-0000-0000-00000000000b'),
  'Queda una sola emisora: la que usaba la cotización (' || count(*) || ')' FROM public.empresas;
INSERT INTO r (ok, txt) SELECT empresa_id = 'e3300000-0000-0000-0000-00000000000b',
  'La cotización enviada sigue con su emisora' FROM public.cotizaciones WHERE id = 'c3300000-0000-0000-0000-000000000001';
INSERT INTO r (ok, txt) SELECT empresa_id = 'e3300000-0000-0000-0000-00000000000b',
  'La cuenta que cotizaba con la otra pasa a la que queda' FROM public.profiles WHERE id = :'CESAR';

-- ═══ 2. Los datos ═══
INSERT INTO r (ok, txt) SELECT nombre = 'INNVOLT SpA' AND rut = '78.577.032-3' AND direccion = 'Puente Alto, Región Metropolitana'
    AND telefono = '+56 9 2013 2193' AND email = 'innvolt@innvolt.cl' AND website = 'www.innvolt.cl' AND giro = 'Asesorías e instalaciones eléctricas',
  'Datos de INNVOLT SpA: RUT 78.577.032-3, Puente Alto y el contacto de innvolt.cl' FROM public.empresas;
INSERT INTO r (ok, txt) SELECT banco = 'Banco de Prueba' AND tipo_cuenta = 'Cuenta corriente' AND cuenta_bancaria = '000111222',
  'La cuenta bancaria que le faltaba viene completa de la otra' FROM public.empresas;
INSERT INTO r (ok, txt) SELECT bool_and(rut = '78.577.032-3' AND telefono = '+56 9 2013 2193' AND email = 'innvolt@innvolt.cl' AND web = 'www.innvolt.cl'),
  'La copia de configuracion_empresa también queda al día' FROM public.configuracion_empresa;

-- ═══ 3. No se crea otra, y se puede volver a correr ═══
DO $$ BEGIN
  INSERT INTO public.empresas (nombre) VALUES ('Otra emisora');
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Una segunda emisora debía rechazarse');
EXCEPTION WHEN unique_violation THEN
  INSERT INTO r (ok, txt) VALUES (TRUE, 'Una segunda emisora se rechaza (unique_violation)');
END $$;
\i /tmp/supabase_fase33_empresa_unica.sql
INSERT INTO r (ok, txt) SELECT count(*) = 1 AND bool_and(id = 'e3300000-0000-0000-0000-00000000000b'),
  'Correrla de nuevo deja la misma emisora' FROM public.empresas;

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
