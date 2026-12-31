-- ══════════════════════════════════════════════════════════════════════════════
-- Fase 47: doble factor (el código del celular además de la contraseña).
--   Cada persona lo activa en Mi cuenta. Desde ese momento, una sesión que entró solo con la contraseña
--   no ve ni cambia NADA, ni por la ERP ni directo por la API. A quien no lo activa no le cambia nada.
--   1. sesion_completa(): ¿la sesión actual pasó el segundo paso (o su dueño no lo tiene activado)?
--   2. mis_permisos(), tiene_permiso() y tiene_alguno() la exigen: por ahí pasan las reglas de las
--      tablas, los archivos y la campanita.
--   3. exigir_sesion_completa(): la API la corre antes de cada pedido (también las funciones).
--   4. Sin sesión no se llama ninguna función de la base (varias respondían: el último folio, el anticipo
--      pendiente de una cotización), y una fase nueva que deje una abierta no pasa las pruebas
--      (tests/sql/pruebas_fase47.sql).
-- Requiere la fase 1. Idempotente. Si se vuelve a correr la 1, correr esta después.
-- ══════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.sesion_completa()
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal1') = 'aal2' THEN RETURN TRUE; END IF;
  -- La tabla la crea el servicio de login (en la base de pruebas puede no estar).
  IF to_regclass('auth.mfa_factors') IS NULL THEN RETURN TRUE; END IF;
  RETURN NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = auth.uid() AND f.status = 'verified');
END $$;
REVOKE EXECUTE ON FUNCTION public.sesion_completa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sesion_completa() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.mis_permisos()
RETURNS TEXT[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(ARRAY(
    SELECT DISTINCT unnest(r.permisos)
    FROM public.profiles pf
    JOIN public.usuario_roles ur ON ur.usuario_id = pf.id AND ur.activo
    JOIN public.roles r ON r.id = ur.rol_id AND r.activo
    WHERE pf.id = auth.uid() AND pf.activo AND public.sesion_completa()
  ), '{}'::TEXT[]);
$$;

CREATE OR REPLACE FUNCTION public.tiene_permiso(p TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles pf
    JOIN public.usuario_roles ur ON ur.usuario_id = pf.id AND ur.activo
    JOIN public.roles r ON r.id = ur.rol_id AND r.activo
    WHERE pf.id = auth.uid() AND pf.activo
      AND ('*' = ANY(r.permisos) OR p = ANY(r.permisos))
  ) AND public.sesion_completa();
$$;

CREATE OR REPLACE FUNCTION public.tiene_alguno(ps TEXT[])
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles pf
    JOIN public.usuario_roles ur ON ur.usuario_id = pf.id AND ur.activo
    JOIN public.roles r ON r.id = ur.rol_id AND r.activo
    WHERE pf.id = auth.uid() AND pf.activo
      AND ('*' = ANY(r.permisos) OR r.permisos && ps)
  ) AND public.sesion_completa();
$$;

-- Antes de cada pedido a la API: cubre también las tablas y funciones que solo miran quién es.
CREATE OR REPLACE FUNCTION public.exigir_sesion_completa()
RETURNS VOID LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF current_user = 'authenticated' AND NOT public.sesion_completa() THEN
    RAISE EXCEPTION 'Falta el código de tu celular. Vuelve a entrar.' USING ERRCODE = '42501';
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.exigir_sesion_completa() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.exigir_sesion_completa() TO anon, authenticated, service_role;
ALTER ROLE authenticator SET pgrst.db_pre_request = 'public.exigir_sesion_completa';

-- Los archivos no pasan por esa API: una regla más, que se suma a las de cada depósito.
DROP POLICY IF EXISTS doble_factor ON storage.objects;
CREATE POLICY doble_factor ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.sesion_completa())) WITH CHECK ((SELECT public.sesion_completa()));

-- ─── Sin sesión, ninguna función ─────────────────────────────────────────────
-- Quedan solo las que usan las reglas de las tablas: sin sesión responden que no. Los enlaces públicos
-- (propuesta, visita) pasan por el servidor de la ERP, que usa su propia clave.
DO $$ DECLARE f RECORD; reglas TEXT; BEGIN
  SELECT string_agg(COALESCE(qual, '') || ' ' || COALESCE(with_check, ''), ' ') INTO reglas FROM pg_policies;
  FOR f IN SELECT p.oid, p.oid::regprocedure AS firma, p.proname FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND pg_get_userbyid(p.proowner) = current_user LOOP
    -- A quien tiene sesión no le cambia nada: conserva las que ya podía llamar.
    IF has_function_privilege('authenticated', f.oid, 'EXECUTE') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.firma); END IF;
    IF has_function_privilege('service_role', f.oid, 'EXECUTE') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.firma); END IF;
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f.firma);
    IF f.proname IN ('tiene_permiso', 'tiene_alguno', 'exigir_sesion_completa') OR reglas ~ ('\m' || f.proname || '\(') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon', f.firma);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';
