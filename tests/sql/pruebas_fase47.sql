\set ON_ERROR_STOP 0
\set QUIET 1
-- Pruebas de la fase 47 (doble factor): con el factor activado, la contraseña sola no ve nada; con el
-- código, todo como siempre; y a quien no lo activó no le cambia nada.
\i /tmp/supabase_fase47_doble_factor.sql
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT, nivel TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', uid, false), set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', nivel)::TEXT, false); $$;
CREATE OR REPLACE FUNCTION pg_temp.pasa() RETURNS BOOLEAN LANGUAGE plpgsql AS $$
  BEGIN PERFORM public.exigir_sesion_completa(); RETURN TRUE; EXCEPTION WHEN insufficient_privilege THEN RETURN FALSE; END $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
-- La tabla es del servicio de login: si no está en esta base, un sustituto (y se quita al final).
SELECT to_regclass('auth.mfa_factors') IS NULL AS falta \gset
\if :falta
  CREATE TABLE auth.mfa_factors (id UUID PRIMARY KEY, user_id UUID, factor_type TEXT, status TEXT, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now());
\endif

SELECT pg_temp.como(:'CESAR', 'aal1');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT public.tiene_permiso('usuarios.gestionar') AND pg_temp.pasa() AND (SELECT count(*) FROM public.clientes) > 0, 'Sin doble factor activado, entra como siempre';
RESET ROLE;

INSERT INTO auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at) VALUES ('f4700000-0000-0000-0000-000000000001', :'CESAR', 'totp', 'unverified', now(), now());
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT public.tiene_permiso('usuarios.gestionar'), 'A medio activar todavía no lo exige';
RESET ROLE;

UPDATE auth.mfa_factors SET status = 'verified' WHERE user_id = :'CESAR';
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT NOT public.tiene_permiso('usuarios.gestionar') AND NOT public.tiene_alguno(ARRAY['clientes.ver']) AND public.mis_permisos() = '{}', 'Con la contraseña sola: ningún permiso';
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Con la contraseña sola: ningún cliente' FROM public.clientes;
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Con la contraseña sola: ningún archivo' FROM storage.objects;
INSERT INTO r (ok, txt) SELECT NOT pg_temp.pasa(), 'Con la contraseña sola: la API no la atiende';
RESET ROLE;
SELECT pg_temp.como(:'CESAR', 'aal2');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT public.tiene_permiso('usuarios.gestionar') AND pg_temp.pasa() AND (SELECT count(*) FROM public.clientes) > 0, 'Con el código: todo como siempre';
RESET ROLE;
SELECT pg_temp.como(:'JOAQUIN', 'aal1');
SET ROLE authenticated;
INSERT INTO r (ok, txt) SELECT pg_temp.pasa(), 'El doble factor de uno no afecta a los demás';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT EXISTS (SELECT 1 FROM pg_db_role_setting s JOIN pg_roles o ON o.oid = s.setrole WHERE o.rolname = 'authenticator' AND 'pgrst.db_pre_request=public.exigir_sesion_completa' = ANY(s.setconfig)), 'La API la corre antes de cada pedido';

-- Si falla por una función nueva: en su fase, REVOKE EXECUTE ON FUNCTION … FROM PUBLIC, anon (y GRANT a authenticated).
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Sin sesión no se llama ninguna función que entregue algo' || COALESCE(': ' || string_agg(p.oid::regprocedure::TEXT, ', '), '')
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef AND p.prorettype <> 'trigger'::regtype
   AND has_function_privilege('anon', p.oid, 'EXECUTE')
   AND NOT (SELECT string_agg(COALESCE(qual, '') || COALESCE(with_check, ''), ' ') FROM pg_policies) ~ ('\m' || p.proname || '\(')
   AND p.proname NOT IN ('tiene_permiso', 'tiene_alguno', 'sesion_completa');
INSERT INTO r (ok, txt) SELECT has_function_privilege('authenticated', 'public.cot_ultimo_numero()', 'EXECUTE') AND has_function_privilege('service_role', 'public.aceptar_propuesta_visita(uuid, jsonb)', 'EXECUTE'), 'Con sesión se llaman como siempre';

DELETE FROM auth.mfa_factors WHERE id = 'f4700000-0000-0000-0000-000000000001';
\if :falta
  DROP TABLE auth.mfa_factors;
\endif
SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);
SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE ok IS NOT TRUE) || ' fallas' FROM r;
