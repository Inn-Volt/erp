-- ═══════════════════════════════════════════════════════════════════════════
-- Fase 43: una cotización entre varios, en vivo, y cobrar solo la mano de obra.
--   1. Los permisos del canal de cada cotización («cotizacion:<id>»): entra y ve quien puede ver
--      cotizaciones; manda cambios quien puede crearlas o aprobarlas. Es un canal privado de Realtime:
--      sin estos permisos nadie entra, y la app sigue como siempre (cada uno edita y guarda).
--   2. cot_invitar: avisa a alguien del equipo para editar juntos un borrador.
--   3. El descuento de un material que no se cobra ya no pide aprobación.
-- No hay que cambiar nada en los ajustes de Realtime. Requiere las fases 1, 2 y 17 (si se vuelve a correr la
-- 17, correr esta después). Idempotente.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. El canal de una cotización ───────────────────────────────────────────
-- Con los permisos de quien pregunta: si no puede ver la cotización, para esa persona el canal no existe.
CREATE OR REPLACE FUNCTION public.es_canal_de_cotizacion(p_canal TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN p_canal ~ '^cotizacion:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    THEN EXISTS (SELECT 1 FROM public.cotizaciones WHERE id = substr(p_canal, 12)::UUID)
    ELSE FALSE END;
$$;
REVOKE EXECUTE ON FUNCTION public.es_canal_de_cotizacion(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.es_canal_de_cotizacion(TEXT) TO authenticated;

DROP POLICY IF EXISTS cotizacion_en_vivo_recibir ON realtime.messages;
CREATE POLICY cotizacion_en_vivo_recibir ON realtime.messages FOR SELECT TO authenticated
  USING (extension IN ('broadcast', 'presence') AND public.es_canal_de_cotizacion((SELECT realtime.topic())));
DROP POLICY IF EXISTS cotizacion_en_vivo_mandar ON realtime.messages;
CREATE POLICY cotizacion_en_vivo_mandar ON realtime.messages FOR INSERT TO authenticated
  WITH CHECK (public.es_canal_de_cotizacion((SELECT realtime.topic()))
    AND (extension = 'presence'
      OR (extension = 'broadcast' AND (SELECT public.tiene_alguno(ARRAY['cotizaciones.crear', 'cotizaciones.aprobar'])))));

-- ─── 2. Invitar a editarla juntos ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cot_invitar(p_cot UUID, p_usuario UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.cotizaciones; v_quien TEXT; v_url TEXT := '/cotizador?edit=' || p_cot;
BEGIN
  IF NOT public.tiene_permiso('cotizaciones.crear') THEN
    RAISE EXCEPTION 'No tienes permiso para editar cotizaciones.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM public.cotizaciones WHERE id = p_cot;
  IF c.id IS NULL OR c.estado NOT IN ('Borrador', 'Pendiente') THEN
    RAISE EXCEPTION 'Solo se edita entre varios una cotización en borrador.' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles pf
    JOIN public.usuario_roles ur ON ur.usuario_id = pf.id AND ur.activo
    JOIN public.roles r ON r.id = ur.rol_id AND r.activo
    WHERE pf.id = p_usuario AND pf.activo AND ('*' = ANY(r.permisos) OR 'cotizaciones.ver' = ANY(r.permisos))
  ) THEN
    RAISE EXCEPTION 'Esa persona no tiene permiso para ver cotizaciones.' USING ERRCODE = '23514';
  END IF;
  -- Tocar «Invitar» dos veces no manda dos avisos.
  IF EXISTS (SELECT 1 FROM public.notificaciones WHERE usuario_id = p_usuario AND tipo = 'cotizacion_en_vivo' AND url = v_url
             AND leida_at IS NULL AND created_at > NOW() - INTERVAL '10 minutes') THEN RETURN; END IF;
  SELECT NULLIF(trim(nombre), '') INTO v_quien FROM public.profiles WHERE id = auth.uid();
  PERFORM public.notificar_usuario(p_usuario, 'cotizacion_en_vivo',
    COALESCE(v_quien, 'Alguien del equipo') || ' te invita a editar la cotización IV-' || lpad(c.folio::TEXT, 4, '0'),
    COALESCE(NULLIF(trim(c.titulo), ''), 'Cotización') || ' · ábrela y vean los cambios al mismo tiempo', v_url);
END $$;
REVOKE EXECUTE ON FUNCTION public.cot_invitar(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cot_invitar(UUID, UUID) TO authenticated;

-- ─── 3. El mayor descuento, sin los materiales que no se cobran ──────────────
-- Igual que en la fase 17: van en la lista, sin precio, así que su descuento no rebaja nada.
CREATE OR REPLACE FUNCTION public.cot_descuento_mayor(c public.cotizaciones)
RETURNS NUMERIC LANGUAGE sql STABLE SET search_path = public AS $$
  WITH partidas AS (
    SELECT p->>'id' AS id,
           CASE WHEN p->>'tipo' = 'cargo' THEN 0
                ELSE LEAST(GREATEST(COALESCE(NULLIF(p->>'descuento', '')::NUMERIC, 0), 0), 100) END AS pct
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.partidas) = 'array' THEN c.partidas ELSE '[]'::JSONB END) p
  ), lineas AS (
    SELECT LEAST(GREATEST(COALESCE(NULLIF(x->>'descuento', '')::NUMERIC, 0), 0), 100) AS dl,
           COALESCE((SELECT pct FROM partidas WHERE id = x->>'partidaId' LIMIT 1), 0) AS dp
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.items) = 'array' THEN c.items ELSE '[]'::JSONB END) x
    WHERE NOT (x->>'categoria' IS NOT DISTINCT FROM 'material' AND x->>'sinCobro' IS NOT DISTINCT FROM 'true')
  )
  SELECT round(GREATEST(COALESCE(MAX((1 - (1 - dl / 100) * (1 - dp / 100)) * 100), 0), COALESCE(c.descuento_global, 0)), 2)
  FROM lineas;
$$;
GRANT EXECUTE ON FUNCTION public.cot_descuento_mayor(public.cotizaciones) TO authenticated;
