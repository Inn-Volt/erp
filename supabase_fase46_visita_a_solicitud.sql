-- ══════════════════════════════════════════════════════════════════════════════
-- Fase 46: la propuesta de visita con nombre, y de la solicitud al informe.
--   1. propuestas_visita.referencia: el nombre con que InnVolt la anota al enviarla, para saber cuál es
--      cuál. Es interno: el cliente no lo ve. Cuando deja sus datos, se muestra el suyo.
--   2. nombrar_propuesta_visita(): cambiar ese nombre.
--   3. restaurar_propuesta_visita(): una anulada o vencida vuelve a servir, con el mismo enlace y sus días
--      de validez contados desde hoy.
--   4. informes_servicio.solicitud_id: el informe recuerda de qué solicitud salió (también si se hizo
--      desde su visita), y con eso la cotización del informe queda en la misma solicitud.
-- Requiere las fases 34, 39 y 40. Idempotente. Si se vuelve a correr la 34, correr esta después.
-- ══════════════════════════════════════════════════════════════════════════════

-- ─── 1. El nombre interno ────────────────────────────────────────────────────
ALTER TABLE public.propuestas_visita ADD COLUMN IF NOT EXISTS referencia TEXT CHECK (length(referencia) <= 120);

CREATE OR REPLACE FUNCTION public.nombrar_propuesta_visita(p_id UUID, p_referencia TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.tiene_permiso('cotizaciones.crear') THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar propuestas.' USING ERRCODE = '42501';
  END IF;
  IF btrim(COALESCE(p_referencia, '')) = '' THEN RAISE EXCEPTION 'Escribe un nombre.' USING ERRCODE = '23514'; END IF;
  UPDATE public.propuestas_visita SET referencia = btrim(p_referencia) WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Esa propuesta ya no existe.' USING ERRCODE = '23514'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.nombrar_propuesta_visita(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nombrar_propuesta_visita(UUID, TEXT) TO authenticated;

-- ─── 2. Restaurar una anulada o vencida ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.restaurar_propuesta_visita(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_hoy DATE := (NOW() AT TIME ZONE 'America/Santiago')::DATE;
BEGIN
  IF NOT public.tiene_permiso('cotizaciones.crear') THEN
    RAISE EXCEPTION 'No tienes permiso para restaurar propuestas.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.propuestas_visita SET estado = 'Enviada',
         valida_hasta = v_hoy + NULLIF(COALESCE((propuesta->>'dias_validez')::NUMERIC::INT, 0), 0)
   WHERE id = p_id AND (estado = 'Anulada' OR (estado = 'Enviada' AND valida_hasta < v_hoy));
  IF NOT FOUND THEN RAISE EXCEPTION 'Esa propuesta ya está vigente o firmada.' USING ERRCODE = '23514'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.restaurar_propuesta_visita(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restaurar_propuesta_visita(UUID) TO authenticated;

-- ─── 3. El informe y su solicitud ────────────────────────────────────────────
ALTER TABLE public.informes_servicio ADD COLUMN IF NOT EXISTS solicitud_id UUID REFERENCES public.solicitudes(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_informes_servicio_solicitud ON public.informes_servicio(solicitud_id) WHERE solicitud_id IS NOT NULL;

-- La de la fase 34, más la solicitud: se toma de la visita si no viene, y borrarla no choca con un informe terminado.
CREATE OR REPLACE FUNCTION public.informe_servicio_antes()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  -- Lo que sí puede cambiar con el informe terminado: los enlaces (al borrar un cliente o una visita).
  v_libres TEXT[] := ARRAY['cliente_id','agendamiento_id','cotizacion_id','solicitud_id','tecnico_id','created_by','modificado_por','updated_at'];
BEGIN
  IF TG_OP = 'INSERT' AND NEW.solicitud_id IS NULL AND NEW.agendamiento_id IS NOT NULL THEN
    SELECT a.solicitud_id INTO NEW.solicitud_id FROM public.agendamientos a WHERE a.id = NEW.agendamiento_id;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.estado = 'terminado' AND NEW.estado = 'terminado'
       AND (to_jsonb(NEW) - v_libres) IS DISTINCT FROM (to_jsonb(OLD) - v_libres) THEN
      RAISE EXCEPTION 'El informe ya está terminado: ábrelo de nuevo para corregirlo' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.estado = 'terminado' AND NEW.estado = 'borrador' THEN
      NEW.firma_path := NULL; NEW.firmado_at := NULL;
    END IF;
    NEW.updated_at := NOW();
    IF auth.uid() IS NOT NULL THEN NEW.modificado_por := auth.uid(); END IF;
  END IF;
  IF TG_OP = 'INSERT' OR OLD.estado = 'borrador' OR NEW.estado = 'borrador' THEN
    SELECT nombre, cargo INTO NEW.responsable_nombre, NEW.responsable_cargo FROM public.profiles WHERE id = NEW.tecnico_id;
  END IF;
  NEW.terminado_at := CASE WHEN NEW.estado = 'terminado' THEN COALESCE(NEW.terminado_at, NOW()) END;
  RETURN NEW;
END $$;

-- Los que ya se hicieron desde una visita con solicitud.
UPDATE public.informes_servicio i SET solicitud_id = a.solicitud_id
  FROM public.agendamientos a
 WHERE a.id = i.agendamiento_id AND i.solicitud_id IS NULL AND a.solicitud_id IS NOT NULL;
