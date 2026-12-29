-- ═══════════════════════════════════════════════════════════════════════════
-- Fase 44: un gasto se rinde también en un informe de servicio o en una tarea.
--   1. gastos.informe_id y gastos.tarea_id. Si el informe es de un trabajo (cotización aprobada), el gasto
--      suma también al costo de ese trabajo.
--   2. Las reglas de los gastos (las de la fase 19) aceptan esos destinos. Si se borra el informe o la
--      tarea, el gasto se queda: lo que se le debe a la persona no se pierde.
--   3. El aviso de un gasto rendido dice de qué informe o tarea es.
-- Requiere las fases 19 y 34 (si se vuelve a correr la 19, correr esta después). Idempotente.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.gastos ADD COLUMN IF NOT EXISTS informe_id UUID REFERENCES public.informes_servicio(id) ON DELETE SET NULL;
ALTER TABLE public.gastos ADD COLUMN IF NOT EXISTS tarea_id   UUID REFERENCES public.tareas(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_gastos_informe ON public.gastos(informe_id) WHERE informe_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_gastos_tarea   ON public.gastos(tarea_id)   WHERE tarea_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.gastos_reglas()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c RECORD; v_disp NUMERIC; v_paga BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  -- Se borró su informe o su tarea: el gasto se queda (lo que se debe no se pierde), sin destino.
  IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1
     AND ((OLD.informe_id IS NOT NULL AND NEW.informe_id IS NULL) OR (OLD.tarea_id IS NOT NULL AND NEW.tarea_id IS NULL)) THEN
    RETURN NEW;
  END IF;
  v_paga := public.tiene_permiso('gastos.aprobar');
  IF TG_OP = 'INSERT' THEN
    NEW.estado := 'rendido'; NEW.revisado_por := NULL; NEW.revisado_at := NULL; NEW.motivo_rechazo := NULL;
    -- La boleta (foto o archivo), salvo que no la hayan dado.
    IF COALESCE(NEW.boleta_path, '') = '' AND NOT COALESCE(NEW.sin_boleta, FALSE) THEN
      RAISE EXCEPTION 'Agrega la boleta, con foto o archivo (o marca que no te la dieron).' USING ERRCODE = '23514';
    END IF;
  END IF;
  -- Uno que se quedó sin destino se puede pagar y observar igual.
  IF COALESCE(NEW.cotizacion_id, NEW.proyecto_id, NEW.ot_id, NEW.informe_id, NEW.tarea_id) IS NULL
     AND (TG_OP = 'INSERT' OR COALESCE(OLD.cotizacion_id, OLD.proyecto_id, OLD.ot_id, OLD.informe_id, OLD.tarea_id) IS NOT NULL) THEN
    RAISE EXCEPTION 'Elige a qué corresponde el gasto: un trabajo, un proyecto, un informe o una tarea.' USING ERRCODE = '23514';
  END IF;
  -- El de un informe que es de un trabajo suma también al costo de ese trabajo.
  IF NEW.informe_id IS NOT NULL AND NEW.cotizacion_id IS NULL THEN
    SELECT co.id INTO NEW.cotizacion_id FROM public.informes_servicio i JOIN public.cotizaciones co ON co.id = i.cotizacion_id
     WHERE i.id = NEW.informe_id AND co.estado = 'Aprobada';
  END IF;
  IF NEW.cotizacion_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.cotizacion_id IS DISTINCT FROM OLD.cotizacion_id)
     AND NOT EXISTS (SELECT 1 FROM public.cotizaciones WHERE id = NEW.cotizacion_id AND estado = 'Aprobada') THEN
    RAISE EXCEPTION 'Los gastos van en una cotización aprobada (un trabajo).' USING ERRCODE = '23514';
  END IF;

  -- ¿Con qué se pagó? Del fondo lo que alcance; el resto lo puso la persona. La tarjeta de la empresa no toca el fondo.
  IF TG_OP = 'INSERT' OR NEW.monto IS DISTINCT FROM OLD.monto OR NEW.pagado_con IS DISTINCT FROM OLD.pagado_con THEN
    IF NEW.pagado_con = 'empresa' THEN
      IF NOT v_paga THEN RAISE EXCEPTION 'Solo quien paga las rendiciones usa la tarjeta de la empresa.' USING ERRCODE = '42501'; END IF;
      NEW.monto_fondo := 0; NEW.monto_propio := 0;
    ELSE
      PERFORM pg_advisory_xact_lock(hashtext('fondo:' || NEW.usuario_id::TEXT));
      SELECT * INTO c FROM public.fondo_cuentas(NEW.usuario_id);
      v_disp := GREATEST(c.disponible + CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.monto_fondo, 0) ELSE 0 END, 0);
      NEW.monto_fondo := LEAST(v_disp, NEW.monto);
      NEW.monto_propio := NEW.monto - NEW.monto_fondo;
      NEW.pagado_con := CASE WHEN NEW.monto_propio = 0 THEN 'fondo' WHEN NEW.monto_fondo = 0 THEN 'propio' ELSE 'mixto' END;
    END IF;
  END IF;
  IF TG_OP = 'INSERT' THEN RETURN NEW; END IF;

  IF NEW.estado IS DISTINCT FROM OLD.estado THEN
    IF NEW.estado = 'observado' THEN
      IF NOT v_paga THEN RAISE EXCEPTION 'Solo quien paga las rendiciones observa un gasto.' USING ERRCODE = '42501'; END IF;
      IF OLD.estado <> 'rendido' THEN RAISE EXCEPTION 'Solo se observa un gasto rendido (no uno ya pagado).' USING ERRCODE = '23514'; END IF;
      IF COALESCE(trim(NEW.motivo_rechazo), '') = '' THEN RAISE EXCEPTION 'Di qué hay que corregir.' USING ERRCODE = '23514'; END IF;
      NEW.revisado_por := auth.uid(); NEW.revisado_at := NOW();
      PERFORM public.notificar_usuario(NEW.usuario_id, 'gasto_observado', 'Observaron un gasto tuyo (' || to_char(NEW.monto, 'FM$999G999G999') || ')',
        NEW.motivo_rechazo, '/gastos');
      RETURN NEW;
    END IF;
    IF NOT v_paga AND NOT (OLD.estado = 'observado' AND NEW.estado = 'rendido' AND OLD.usuario_id = auth.uid()) THEN
      RAISE EXCEPTION 'Solo quien paga las rendiciones marca un gasto como reembolsado.' USING ERRCODE = '42501';
    END IF;
    IF NEW.estado NOT IN ('rendido','reembolsado') THEN
      RAISE EXCEPTION 'Las rendiciones no se aprueban ni se rechazan: quedan rendidas, observadas o reembolsadas.' USING ERRCODE = '23514';
    END IF;
    NEW.revisado_por := auth.uid(); NEW.revisado_at := NOW();
    IF NEW.estado = 'reembolsado' AND COALESCE(current_setting('innvolt.pago_fondo', true), '') <> 'on' THEN
      PERFORM public.notificar_usuario(NEW.usuario_id, 'gasto_reembolsado', 'Te reembolsaron un gasto',
        to_char(NEW.monto, 'FM$999G999G999') || COALESCE(' · ' || NEW.descripcion, ''), '/gastos');
    END IF;
  ELSIF OLD.estado = 'observado' AND OLD.usuario_id = auth.uid() THEN
    -- La persona corrigió lo observado: vuelve a «rendido».
    NEW.estado := 'rendido'; NEW.motivo_rechazo := NULL;
  ELSIF OLD.estado NOT IN ('rendido','observado') AND NOT v_paga THEN
    RAISE EXCEPTION 'Un gasto ya reembolsado no se cambia.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.aviso_gasto_rendido()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_quien TEXT; v_donde TEXT;
BEGIN
  SELECT COALESCE(nombre, email) INTO v_quien FROM public.profiles WHERE id = NEW.usuario_id;
  SELECT COALESCE((SELECT 'IT-' || lpad(folio::TEXT, 4, '0') FROM public.informes_servicio WHERE id = NEW.informe_id),
                  (SELECT left(titulo, 60) FROM public.tareas WHERE id = NEW.tarea_id),
                  (SELECT 'IV-' || lpad(folio::TEXT, 4, '0') FROM public.cotizaciones WHERE id = NEW.cotizacion_id),
                  (SELECT 'PR-' || lpad(folio::TEXT, 4, '0') FROM public.proyectos WHERE id = NEW.proyecto_id), 'Sin trabajo') INTO v_donde;
  PERFORM public.notificar('gastos.aprobar', 'gasto_rendido', COALESCE(v_quien, 'Alguien') || ' rindió ' || to_char(NEW.monto, 'FM$999G999G999'),
    v_donde || COALESCE(' · ' || NEW.descripcion, '') || CASE NEW.pagado_con
      WHEN 'fondo' THEN ' · de su fondo' WHEN 'empresa' THEN ' · con la tarjeta de la empresa'
      WHEN 'mixto' THEN ' · puso ' || to_char(NEW.monto_propio, 'FM$999G999G999') || ' de su bolsillo'
      WHEN 'propio' THEN ' · lo puso de su bolsillo'
      ELSE CASE WHEN NEW.anticipo_id IS NOT NULL THEN ' · contra anticipo' ELSE '' END END
    || CASE WHEN NEW.sin_boleta THEN ' · sin boleta' ELSE '' END, '/gastos');
  RETURN NULL;
END $$;
