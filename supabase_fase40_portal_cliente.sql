-- ══════════════════════════════════════════════════════════════════════════════
-- Fase 40: el enlace de la propuesta de visita es el portal del cliente.
--   1. El cliente se registra desde el enlace (/v/<token>), sin clave: sus datos quedan en la propuesta.
--   2. registrar_propuesta_visita(): crea su ficha en `clientes` y su solicitud, aunque todavía no firme,
--      y avisa. Si ya era cliente (mismo RUT o, sin RUT, mismo correo o teléfono) usa su ficha SIN tocarla.
--   3. aceptar_propuesta_visita(): firma sobre lo registrado; sigue habiendo UNA solicitud.
-- Con la ficha y la solicitud, la visita, el informe y la cotización salen con sus datos puestos.
-- Las dos funciones las llama solo el servidor de la app. Requiere la fase 39. Idempotente.
-- Si se vuelve a correr la 15 o la 39, correr esta después.
-- ══════════════════════════════════════════════════════════════════════════════

-- ─── 1. Los datos del registro ───────────────────────────────────────────────
ALTER TABLE public.propuestas_visita ADD COLUMN IF NOT EXISTS registrada_at TIMESTAMPTZ;
ALTER TABLE public.propuestas_visita ADD COLUMN IF NOT EXISTS empresa       TEXT;
ALTER TABLE public.propuestas_visita ADD COLUMN IF NOT EXISTS cliente_id    UUID REFERENCES public.clientes(id) ON DELETE SET NULL;
-- La ficha nació de este registro: solo así se corrige cuando el cliente corrige sus datos.
ALTER TABLE public.propuestas_visita ADD COLUMN IF NOT EXISTS cliente_nuevo BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_propuestas_visita_cliente ON public.propuestas_visita(cliente_id) WHERE cliente_id IS NOT NULL;

-- Las firmadas antes de esta fase ya traían los datos.
UPDATE public.propuestas_visita v SET registrada_at = v.aceptada_at,
       cliente_id = (SELECT s.cliente_id FROM public.solicitudes s WHERE s.id = v.solicitud_id)
 WHERE v.aceptada_at IS NOT NULL AND v.registrada_at IS NULL;

DROP POLICY IF EXISTS propuestas_visita_crear ON public.propuestas_visita;
CREATE POLICY propuestas_visita_crear ON public.propuestas_visita FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tiene_permiso('cotizaciones.crear')) AND enviada_por = (SELECT auth.uid())
              AND estado = 'Enviada' AND aceptada_at IS NULL AND firma IS NULL AND solicitud_id IS NULL
              AND registrada_at IS NULL AND cliente_id IS NULL AND NOT cliente_nuevo);

-- ─── 2. Registrarse ──────────────────────────────────────────────────────────
/** `p`: nombre, empresa, rut, telefono, correo, direccion, necesita y horario. Se puede repetir para corregir, hasta firmar.
    Devuelve 'ok', 'no_existe', 'respondida', 'anulada' o 'vencida'. */
CREATE OR REPLACE FUNCTION public.registrar_propuesta_visita(p_token UUID, p JSONB, p_avisar BOOLEAN DEFAULT TRUE)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.propuestas_visita; v_cli UUID; v_nuevo BOOLEAN; v_sol UUID;
        v_nombre  TEXT := btrim(COALESCE(p->>'nombre', ''));
        v_empresa TEXT := NULLIF(btrim(p->>'empresa'), '');
        v_correo  TEXT := NULLIF(btrim(p->>'correo'), '');
        v_rut     TEXT := regexp_replace(upper(COALESCE(p->>'rut', '')), '[^0-9K]', '', 'g');
        v_fono    TEXT := right(regexp_replace(COALESCE(p->>'telefono', ''), '\D', '', 'g'), 8);
        v_horario TEXT := 'Horario que le acomoda: ' || NULLIF(btrim(p->>'horario'), '');
BEGIN
  SELECT * INTO v FROM public.propuestas_visita WHERE token = p_token FOR UPDATE;
  IF NOT FOUND THEN RETURN 'no_existe'; END IF;
  IF v.estado = 'Aceptada' THEN RETURN 'respondida'; END IF;
  IF v.estado = 'Anulada' THEN RETURN 'anulada'; END IF;
  IF v.valida_hasta < (NOW() AT TIME ZONE 'America/Santiago')::DATE THEN RETURN 'vencida'; END IF;
  IF v_nombre = '' OR btrim(COALESCE(p->>'necesita', '')) = '' THEN
    RAISE EXCEPTION 'Faltan el nombre o lo que necesita.' USING ERRCODE = '23514';
  END IF;

  -- Su ficha: la que ya tiene o una nueva.
  v_cli := v.cliente_id; v_nuevo := v.cliente_nuevo AND v_cli IS NOT NULL;
  IF v_cli IS NULL THEN
    IF length(v_rut) > 1 THEN
      SELECT c.id INTO v_cli FROM public.clientes c
       WHERE regexp_replace(upper(COALESCE(c.rut, '')), '[^0-9K]', '', 'g') = v_rut ORDER BY c.created_at LIMIT 1;
    END IF;
    IF v_cli IS NULL THEN
      -- Por correo o teléfono, salvo que los RUT digan que son distintos (dos empresas de la misma persona).
      SELECT c.id INTO v_cli FROM public.clientes c
       WHERE (length(v_rut) <= 1 OR regexp_replace(upper(COALESCE(c.rut, '')), '[^0-9K]', '', 'g') = '')
         AND (lower(btrim(c.email)) = lower(v_correo)
              OR (length(v_fono) = 8 AND right(regexp_replace(COALESCE(c.telefono, ''), '\D', '', 'g'), 8) = v_fono))
       ORDER BY (lower(btrim(c.email)) = lower(v_correo)) DESC NULLS LAST, c.created_at LIMIT 1;
    END IF;
    IF v_cli IS NULL THEN
      INSERT INTO public.clientes (nombre_cliente, empresa, rut, email, telefono, direccion, contacto_nombre, tipo_persona, origen)
      VALUES (v_nombre, v_empresa, COALESCE(p->>'rut', ''), v_correo, p->>'telefono', p->>'direccion', v_nombre,
              CASE WHEN v_empresa IS NULL THEN 'persona' ELSE 'empresa' END, 'Propuesta de visita')
      RETURNING id INTO v_cli;
      v_nuevo := TRUE;
    END IF;
  ELSIF v_nuevo AND (v.nombre, v.empresa, v.rut, v.correo, v.telefono, v.direccion)
        IS DISTINCT FROM (v_nombre, v_empresa, p->>'rut', v_correo, p->>'telefono', p->>'direccion') THEN
    UPDATE public.clientes SET nombre_cliente = v_nombre, empresa = v_empresa, rut = COALESCE(p->>'rut', ''), email = v_correo,
           telefono = p->>'telefono', direccion = p->>'direccion', contacto_nombre = v_nombre,
           tipo_persona = CASE WHEN v_empresa IS NULL THEN 'persona' ELSE 'empresa' END
     WHERE id = v_cli;
  END IF;

  -- Su solicitud: una sola. Desde que InnVolt la toma, ya no se le cambia lo escrito.
  IF v.solicitud_id IS NULL THEN
    INSERT INTO public.solicitudes (cliente_id, contacto, contacto_telefono, contacto_email, direccion, descripcion, info_adicional,
                                    observaciones, prioridad, origen, created_by, historial)
    VALUES (v_cli, v_nombre, p->>'telefono', v_correo, p->>'direccion', p->>'necesita', v_horario,
            'Se registró; todavía no firma la propuesta.', 'Media', 'Propuesta de visita', v_nombre,
            jsonb_build_array(jsonb_build_object('fecha', NOW(), 'texto', 'Se registró desde el enlace de la propuesta de visita.')))
    RETURNING id INTO v_sol;
  ELSE
    v_sol := v.solicitud_id;
    UPDATE public.solicitudes SET contacto = v_nombre, contacto_telefono = p->>'telefono', contacto_email = v_correo,
           direccion = p->>'direccion', descripcion = p->>'necesita', info_adicional = v_horario
     WHERE id = v_sol AND estado = 'NUEVA';
  END IF;

  UPDATE public.propuestas_visita SET registrada_at = COALESCE(registrada_at, NOW()), vista_at = COALESCE(vista_at, NOW()),
         cliente_id = v_cli, cliente_nuevo = v_nuevo, solicitud_id = v_sol,
         nombre = v_nombre, empresa = v_empresa, rut = p->>'rut', telefono = p->>'telefono', correo = v_correo,
         direccion = p->>'direccion', necesita = p->>'necesita', horario = p->>'horario'
   WHERE id = v.id;

  IF p_avisar AND v.registrada_at IS NULL THEN
    PERFORM public.notificar('solicitudes.crear', 'solicitud_nueva', 'Se registró para una visita · ' || COALESCE(v_empresa, v_nombre),
      left(concat_ws(' · ', 'Falta su firma', p->>'telefono', p->>'necesita'), 140), '/solicitudes?ver=' || v_sol);
  END IF;
  RETURN 'ok';
END $$;
REVOKE EXECUTE ON FUNCTION public.registrar_propuesta_visita(UUID, JSONB, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_propuesta_visita(UUID, JSONB, BOOLEAN) TO service_role;

-- ─── 3. Aceptar y firmar ─────────────────────────────────────────────────────
/** `p`: los datos del registro más valor_id, firma y resumen (lo que aceptó, en palabras). Devuelve lo mismo que registrar. */
CREATE OR REPLACE FUNCTION public.aceptar_propuesta_visita(p_token UUID, p JSONB)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v public.propuestas_visita; v_r TEXT;
BEGIN
  v_r := public.registrar_propuesta_visita(p_token, p, FALSE);
  IF v_r <> 'ok' THEN RETURN v_r; END IF;
  SELECT * INTO v FROM public.propuestas_visita WHERE token = p_token;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v.propuesta->'valores') x WHERE x->>'id' = p->>'valor_id') THEN
    RAISE EXCEPTION 'Ese valor no es de esta propuesta.' USING ERRCODE = '23514';
  END IF;

  UPDATE public.propuestas_visita SET estado = 'Aceptada', aceptada_at = NOW(), valor_id = p->>'valor_id', firma = p->>'firma' WHERE id = v.id;
  UPDATE public.solicitudes SET prioridad = CASE WHEN prioridad = 'Urgente' THEN prioridad ELSE 'Alta' END,
         observaciones = concat_ws(E'\n', NULLIF(observaciones, 'Se registró; todavía no firma la propuesta.'), p->>'resumen'),
         historial = COALESCE(historial, '[]'::JSONB)
           || jsonb_build_array(jsonb_build_object('fecha', NOW(), 'texto', 'Aceptó y firmó en línea la propuesta de visita técnica.'))
   WHERE id = v.solicitud_id;
  PERFORM public.notificar('solicitudes.crear', 'solicitud_nueva', 'Visita técnica firmada · ' || COALESCE(v.empresa, v.nombre),
    left(concat_ws(' · ', v.direccion, v.necesita), 140), '/solicitudes?ver=' || v.solicitud_id);
  RETURN 'ok';
END $$;
REVOKE EXECUTE ON FUNCTION public.aceptar_propuesta_visita(UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aceptar_propuesta_visita(UUID, JSONB) TO service_role;

-- ─── 4. El aviso ─────────────────────────────────────────────────────────────
-- El de la fase 15. Las que nacen del enlace las avisan las funciones de arriba (registro y firma).
CREATE OR REPLACE FUNCTION public.aviso_solicitud()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_cli TEXT;
BEGIN
  IF NEW.origen = 'Propuesta de visita' AND auth.uid() IS NULL THEN RETURN NULL; END IF;
  SELECT nombre_cliente INTO v_cli FROM public.clientes WHERE id = NEW.cliente_id;
  PERFORM public.notificar('solicitudes.crear', 'solicitud_nueva',
    'Nueva solicitud' || CASE WHEN NEW.prioridad IN ('Alta','Urgente') THEN ' (' || lower(NEW.prioridad) || ')' ELSE '' END || COALESCE(' · ' || v_cli, ''),
    left(NEW.descripcion, 140), '/solicitudes');
  RETURN NULL;
END $$;
