-- ═══════════════════════════════════════════════════════════════════════════════
-- InnVolt ERP · Fase 34: informes de servicio para el cliente (de cualquier tipo de trabajo)
--   · informes_servicio: un informe libre, hecho en terreno desde el celular. Se arma por puntos
--     (hallazgos o trabajos), cada uno con su nota, sus fotos y su redacción para el cliente.
--     No depende de una visita ni de una planilla; si nace de una visita o de un trabajo, queda
--     enlazado a ellos.
--   · Permisos nuevos: informes.ver (todos) e informes.crear (hacer los propios).
--   · Terminado no se edita: para corregirlo se vuelve a abrir, y la firma del cliente se borra
--     (firmó otra versión).
-- Los informes de visita con planilla (fase 9) y las actas de entrega (fase 8) siguen igual.
-- Ejecutar DESPUÉS de las fases anteriores. Es idempotente.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 1. Permisos (el Administrador los tiene todos) ──────────────────────────
UPDATE public.roles SET permisos = ARRAY(SELECT DISTINCT unnest(permisos || ARRAY['informes.ver','informes.crear']))
 WHERE clave IN ('comercial','administrativo','tecnico');
UPDATE public.roles SET permisos = ARRAY(SELECT DISTINCT unnest(permisos || ARRAY['informes.ver']))
 WHERE clave = 'solo_lectura';

-- ─── 2. Tabla ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.informes_servicio (
  id               UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  folio            SERIAL UNIQUE,                          -- IT-0020 (sigue a los hechos en Word)
  estado           TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','terminado')),
  tipo             TEXT NOT NULL DEFAULT 'levantamiento'
                   CHECK (tipo IN ('levantamiento','correctivo','instalacion','mantencion','inspeccion','otro')),
  servicios        TEXT[] NOT NULL DEFAULT '{}',           -- electricidad, cctv, redes…
  titulo           TEXT NOT NULL DEFAULT '',
  subtitulo        TEXT,                                   -- portada: el servicio realizado
  instalacion      TEXT,                                   -- la instalación revisada o intervenida
  -- El cliente queda copiado: el informe no cambia si después se edita su ficha.
  cliente_id       UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  cliente_nombre   TEXT NOT NULL DEFAULT '',
  cliente_rut      TEXT,
  direccion        TEXT,
  contacto         TEXT,
  agendamiento_id  UUID REFERENCES public.agendamientos(id) ON DELETE SET NULL,
  cotizacion_id    UUID REFERENCES public.cotizaciones(id) ON DELETE SET NULL,
  -- El responsable técnico que firma. Su nombre y cargo se copian de su cuenta y quedan fijos al terminar.
  tecnico_id         UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  responsable_nombre TEXT,
  responsable_cargo  TEXT,
  fecha            DATE NOT NULL DEFAULT CURRENT_DATE,
  hora_inicio      TIME,
  hora_termino     TIME,
  motivo           TEXT,                                   -- qué pidió el cliente
  puntos           JSONB NOT NULL DEFAULT '[]'::JSONB CHECK (jsonb_typeof(puntos) = 'array'),
  materiales       JSONB NOT NULL DEFAULT '[]'::JSONB CHECK (jsonb_typeof(materiales) = 'array'),
  notas_cierre     TEXT,
  resultado        TEXT CHECK (resultado IN ('solucionado','parcial','no_solucionado','otra_visita')),
  resumen          TEXT,
  conclusion       TEXT,
  proximos_pasos   TEXT,                                   -- uno por línea
  ensayos          TEXT[] NOT NULL DEFAULT '{}',           -- mediciones hechas (corriente, aislacion…)
  limitaciones     TEXT,                                   -- corregidas a mano; vacío = el texto de siempre
  recibido_por     TEXT,
  recibido_rut     TEXT,
  firma_path       TEXT,
  firmado_at       TIMESTAMPTZ,
  terminado_at     TIMESTAMPTZ,
  created_by       UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  modificado_por   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Los informes anteriores llegaron al IT-0019: el primero de la app es el IT-0020.
SELECT setval('public.informes_servicio_folio_seq', GREATEST(19, (SELECT last_value FROM public.informes_servicio_folio_seq)));

CREATE INDEX IF NOT EXISTS idx_informes_servicio_fecha      ON public.informes_servicio(fecha DESC, folio DESC);
CREATE INDEX IF NOT EXISTS idx_informes_servicio_cliente    ON public.informes_servicio(cliente_id);
CREATE INDEX IF NOT EXISTS idx_informes_servicio_visita     ON public.informes_servicio(agendamiento_id);
CREATE INDEX IF NOT EXISTS idx_informes_servicio_cotizacion ON public.informes_servicio(cotizacion_id);

ALTER TABLE public.informes_servicio ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.informes_servicio FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.informes_servicio TO authenticated;
GRANT ALL ON public.informes_servicio TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.informes_servicio_folio_seq TO authenticated, service_role;

-- Ve todos quien tiene informes.ver; los demás, los que hicieron o tienen a su nombre.
DROP POLICY IF EXISTS informes_servicio_ver ON public.informes_servicio;
CREATE POLICY informes_servicio_ver ON public.informes_servicio FOR SELECT TO authenticated
  USING ((SELECT public.tiene_permiso('informes.ver')) OR tecnico_id = (SELECT auth.uid()) OR created_by = (SELECT auth.uid()));
DROP POLICY IF EXISTS informes_servicio_crear ON public.informes_servicio;
CREATE POLICY informes_servicio_crear ON public.informes_servicio FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tiene_permiso('informes.crear')) AND created_by = (SELECT auth.uid()));
DROP POLICY IF EXISTS informes_servicio_editar ON public.informes_servicio;
CREATE POLICY informes_servicio_editar ON public.informes_servicio FOR UPDATE TO authenticated
  USING ((SELECT public.tiene_permiso('informes.crear'))
         AND ((SELECT public.tiene_permiso('informes.ver')) OR tecnico_id = (SELECT auth.uid()) OR created_by = (SELECT auth.uid())));
-- Solo se borra un borrador: uno terminado ya lo puede tener el cliente.
DROP POLICY IF EXISTS informes_servicio_eliminar ON public.informes_servicio;
CREATE POLICY informes_servicio_eliminar ON public.informes_servicio FOR DELETE TO authenticated
  USING (estado = 'borrador' AND (SELECT public.tiene_permiso('informes.crear'))
         AND ((SELECT public.tiene_permiso('informes.ver')) OR tecnico_id = (SELECT auth.uid()) OR created_by = (SELECT auth.uid())));

-- ─── 3. Terminar y volver a abrir ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.informe_servicio_antes()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  -- Lo que sí puede cambiar con el informe terminado: los enlaces (al borrar un cliente o una visita).
  v_libres TEXT[] := ARRAY['cliente_id','agendamiento_id','cotizacion_id','tecnico_id','created_by','modificado_por','updated_at'];
BEGIN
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
DROP TRIGGER IF EXISTS trg_informe_servicio_antes ON public.informes_servicio;
CREATE TRIGGER trg_informe_servicio_antes BEFORE INSERT OR UPDATE ON public.informes_servicio
  FOR EACH ROW EXECUTE FUNCTION public.informe_servicio_antes();

-- Al terminar: aviso a quienes ven los informes (menos a quien lo terminó).
CREATE OR REPLACE FUNCTION public.aviso_informe_servicio()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.estado = 'terminado' AND OLD.estado IS DISTINCT FROM 'terminado' THEN
    PERFORM public.notificar('informes.ver', 'informe_servicio',
      'Informe listo: IT-' || lpad(NEW.folio::TEXT, 4, '0') || COALESCE(' · ' || left(NULLIF(NEW.titulo, ''), 70), ''),
      COALESCE(NULLIF(NEW.cliente_nombre, ''), 'Sin cliente') || CASE WHEN NEW.firmado_at IS NOT NULL THEN ' · firmado por el cliente' ELSE '' END,
      '/informes/' || NEW.id);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_aviso_informe_servicio ON public.informes_servicio;
CREATE TRIGGER trg_aviso_informe_servicio AFTER UPDATE OF estado ON public.informes_servicio
  FOR EACH ROW EXECUTE FUNCTION public.aviso_informe_servicio();

-- Auditoría: crear, borrar, terminar y volver a abrir (no cada guardado automático).
DROP TRIGGER IF EXISTS trg_auditoria ON public.informes_servicio;
CREATE TRIGGER trg_auditoria AFTER INSERT OR UPDATE OF estado OR DELETE ON public.informes_servicio
  FOR EACH ROW EXECUTE FUNCTION public.auditar();

-- ─── 4. Fotos y firma: bucket privado de siempre, carpeta informes/<id del informe>/ ───
-- El EXISTS pasa por las políticas de informes_servicio: ve las fotos quien ve el informe.
DROP POLICY IF EXISTS "informes_fotos_select" ON storage.objects;
CREATE POLICY "informes_fotos_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'levantamientos-fotos' AND name LIKE 'informes/%' AND EXISTS (
    SELECT 1 FROM public.informes_servicio i
     WHERE i.id = CASE WHEN split_part(objects.name, '/', 2) ~* '^[0-9a-f-]{36}$' THEN split_part(objects.name, '/', 2)::UUID END));
DROP POLICY IF EXISTS "informes_fotos_insert" ON storage.objects;
CREATE POLICY "informes_fotos_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'levantamientos-fotos' AND name LIKE 'informes/%' AND (SELECT public.tiene_permiso('informes.crear')) AND EXISTS (
    SELECT 1 FROM public.informes_servicio i
     WHERE i.id = CASE WHEN split_part(objects.name, '/', 2) ~* '^[0-9a-f-]{36}$' THEN split_part(objects.name, '/', 2)::UUID END));
DROP POLICY IF EXISTS "informes_fotos_delete" ON storage.objects;
CREATE POLICY "informes_fotos_delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'levantamientos-fotos' AND name LIKE 'informes/%' AND (SELECT public.tiene_permiso('informes.crear')) AND EXISTS (
    SELECT 1 FROM public.informes_servicio i
     WHERE i.estado = 'borrador'
       AND i.id = CASE WHEN split_part(objects.name, '/', 2) ~* '^[0-9a-f-]{36}$' THEN split_part(objects.name, '/', 2)::UUID END));
