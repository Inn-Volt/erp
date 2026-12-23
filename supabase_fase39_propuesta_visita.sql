-- ══════════════════════════════════════════════════════════════════════════════
-- Fase 39: la propuesta de visita técnica se acepta y se firma en línea.
--   1. propuestas_visita: cada envío, con SU enlace (/v/<token>) y una copia de lo que se ofreció ese
--      día (textos, valores y UF): si después cambia el texto base, lo enviado no cambia. No lleva
--      número ni cliente: los datos los escribe quien la acepta.
--   2. aceptar_propuesta_visita(): registra la firma una sola vez y crea la solicitud de la visita (con
--      el cliente enlazado si su RUT ya está en la base). Solo la llama el servidor de la app.
--   3. anular_propuesta_visita(): el enlace deja de servir.
--   4. El aviso de solicitud nueva dice que la visita viene firmada y abre esa solicitud.
-- Requiere la fase 15. Idempotente. Si se vuelve a correr la 15, correr esta después.
-- ══════════════════════════════════════════════════════════════════════════════

-- ─── 1. Los envíos ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.propuestas_visita (
  id             UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  token          UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),   -- la llave del enlace
  estado         TEXT NOT NULL DEFAULT 'Enviada' CHECK (estado IN ('Enviada','Aceptada','Anulada')),
  propuesta      JSONB NOT NULL CHECK (jsonb_typeof(propuesta->'valores') = 'array'),  -- lib/propuestaVisita.ts
  importante     TEXT,                                             -- los textos de Ajustes de ese día
  aclaraciones   TEXT,
  valor_uf       NUMERIC(12,2) CHECK (valor_uf > 0),
  fecha_valor_uf DATE,
  valida_hasta   DATE,                                             -- vacío = sin fecha
  enviada_por    UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  vista_at       TIMESTAMPTZ,
  -- Lo que escribe quien la acepta.
  aceptada_at    TIMESTAMPTZ,
  nombre         TEXT,
  rut            TEXT,
  telefono       TEXT,
  correo         TEXT,
  direccion      TEXT,
  necesita       TEXT,
  horario        TEXT,
  valor_id       TEXT,                                             -- cuál de los valores eligió
  firma          TEXT,                                             -- PNG (data URI)
  solicitud_id   UUID REFERENCES public.solicitudes(id) ON DELETE SET NULL,
  CHECK (estado <> 'Aceptada' OR (aceptada_at IS NOT NULL AND nombre IS NOT NULL AND firma IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_propuestas_visita_fecha     ON public.propuestas_visita(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_propuestas_visita_solicitud ON public.propuestas_visita(solicitud_id) WHERE solicitud_id IS NOT NULL;

ALTER TABLE public.propuestas_visita ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.propuestas_visita FROM anon, authenticated;
GRANT SELECT, INSERT ON public.propuestas_visita TO authenticated;
GRANT ALL ON public.propuestas_visita TO service_role;

-- Trae el RUT y la firma de quien acepta: la ven quienes cotizan o reciben solicitudes.
DROP POLICY IF EXISTS propuestas_visita_ver ON public.propuestas_visita;
CREATE POLICY propuestas_visita_ver ON public.propuestas_visita FOR SELECT TO authenticated
  USING ((SELECT public.tiene_alguno(ARRAY['cotizaciones.crear','solicitudes.crear'])));
-- Se crea recién enviada y a nombre propio; lo demás lo escriben las funciones de abajo.
DROP POLICY IF EXISTS propuestas_visita_crear ON public.propuestas_visita;
CREATE POLICY propuestas_visita_crear ON public.propuestas_visita FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tiene_permiso('cotizaciones.crear')) AND enviada_por = (SELECT auth.uid())
              AND estado = 'Enviada' AND aceptada_at IS NULL AND firma IS NULL AND solicitud_id IS NULL);

-- ─── 2. Aceptar y firmar ─────────────────────────────────────────────────────
/** `p`: nombre, rut, telefono, correo, direccion, necesita, horario, valor_id, firma y resumen (lo que aceptó, en palabras).
    Devuelve 'ok', 'no_existe', 'respondida', 'anulada' o 'vencida'. */
CREATE OR REPLACE FUNCTION public.aceptar_propuesta_visita(p_token UUID, p JSONB)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.propuestas_visita; v_sol UUID; v_cli UUID;
        v_rut TEXT := regexp_replace(upper(COALESCE(p->>'rut', '')), '[^0-9K]', '', 'g');
BEGIN
  SELECT * INTO v FROM public.propuestas_visita WHERE token = p_token FOR UPDATE;
  IF NOT FOUND THEN RETURN 'no_existe'; END IF;
  IF v.estado = 'Aceptada' THEN RETURN 'respondida'; END IF;
  IF v.estado = 'Anulada' THEN RETURN 'anulada'; END IF;
  IF v.valida_hasta < (NOW() AT TIME ZONE 'America/Santiago')::DATE THEN RETURN 'vencida'; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v.propuesta->'valores') x WHERE x->>'id' = p->>'valor_id') THEN
    RAISE EXCEPTION 'Ese valor no es de esta propuesta.' USING ERRCODE = '23514';
  END IF;

  IF length(v_rut) > 1 THEN
    SELECT c.id INTO v_cli FROM public.clientes c
     WHERE regexp_replace(upper(COALESCE(c.rut, '')), '[^0-9K]', '', 'g') = v_rut ORDER BY c.created_at LIMIT 1;
  END IF;
  INSERT INTO public.solicitudes (cliente_id, contacto, contacto_telefono, contacto_email, direccion, descripcion, info_adicional,
                                  observaciones, prioridad, origen, created_by, historial)
  VALUES (v_cli, p->>'nombre', p->>'telefono', p->>'correo', p->>'direccion', p->>'necesita',
          'Horario que le acomoda: ' || NULLIF(p->>'horario', ''), p->>'resumen', 'Alta', 'Propuesta de visita', p->>'nombre',
          jsonb_build_array(jsonb_build_object('fecha', NOW(), 'texto', 'Aceptó y firmó en línea la propuesta de visita técnica.')))
  RETURNING id INTO v_sol;

  UPDATE public.propuestas_visita SET estado = 'Aceptada', aceptada_at = NOW(), vista_at = COALESCE(vista_at, NOW()), solicitud_id = v_sol,
         nombre = p->>'nombre', rut = p->>'rut', telefono = p->>'telefono', correo = p->>'correo', direccion = p->>'direccion',
         necesita = p->>'necesita', horario = p->>'horario', valor_id = p->>'valor_id', firma = p->>'firma'
   WHERE id = v.id;
  RETURN 'ok';
END $$;
REVOKE EXECUTE ON FUNCTION public.aceptar_propuesta_visita(UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aceptar_propuesta_visita(UUID, JSONB) TO service_role;

-- ─── 3. Anular un envío ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.anular_propuesta_visita(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.tiene_permiso('cotizaciones.crear') THEN
    RAISE EXCEPTION 'No tienes permiso para anular propuestas.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.propuestas_visita SET estado = 'Anulada' WHERE id = p_id AND estado = 'Enviada';
  IF NOT FOUND THEN RAISE EXCEPTION 'Esa propuesta ya fue respondida o anulada.' USING ERRCODE = '23514'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.anular_propuesta_visita(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.anular_propuesta_visita(UUID) TO authenticated;

-- ─── 4. El aviso ─────────────────────────────────────────────────────────────
-- El de la fase 15; la visita firmada lo dice en el título y abre su solicitud.
CREATE OR REPLACE FUNCTION public.aviso_solicitud()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cli TEXT;
BEGIN
  IF NEW.origen = 'Propuesta de visita' AND auth.uid() IS NULL THEN
    PERFORM public.notificar('solicitudes.crear', 'solicitud_nueva', 'Visita técnica firmada · ' || NEW.contacto,
      left(concat_ws(' · ', NEW.direccion, NEW.descripcion), 140), '/solicitudes?ver=' || NEW.id);
    RETURN NULL;
  END IF;
  SELECT nombre_cliente INTO v_cli FROM public.clientes WHERE id = NEW.cliente_id;
  PERFORM public.notificar('solicitudes.crear', 'solicitud_nueva',
    'Nueva solicitud' || CASE WHEN NEW.prioridad IN ('Alta','Urgente') THEN ' (' || lower(NEW.prioridad) || ')' ELSE '' END || COALESCE(' · ' || v_cli, ''),
    left(NEW.descripcion, 140), '/solicitudes');
  RETURN NULL;
END $$;
