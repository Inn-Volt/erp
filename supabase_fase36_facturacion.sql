-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- Fase 36: facturación por abono.
-- En las instalaciones (contratos de instalación o confección de especialidades) y en los servicios,
-- la factura se emite cuando se recibe el pago o parte de él: cada abono se factura en el mes en que
-- llega, por lo que llegó. Así el IVA se paga cuando entra la plata (no se ahorra: se paga a tiempo).
--   1. documentos_venta: cada factura (33), factura exenta (34), boleta (39) y nota de crédito (61)
--      emitida, venga del portal del SII (anotada a mano) o de OpenFactura (la anota el servidor).
--   2. Reglas: N° del SII (solo números), fecha no futura, montos que cuadran, una exenta sin IVA y
--      la nota de crédito contra un documento del mismo trabajo, sin pasarse de lo que queda.
--   3. Permisos: la ve facturación y quien lleva la contabilidad; la anota facturación. Lo emitido
--      por OpenFactura y lo traído de antes no se corrige ni se borra (se anula con nota de crédito).
--   4. El PDF del documento (opcional) en el bucket «dte».
--   5. El plan de cobro queda como guía: con la facturación activa, aprobar o terminar ya no crea
--      «Por facturar» por cada cobro del plan (cobros_por_plan = FALSE; TRUE es el modo de antes).
--   6. Las facturas ya anotadas en «Por facturar» pasan a documentos_venta (una vez).
-- Requiere las fases 15 y 25. Idempotente.
-- ═══════════════════════════════════════════════════════════════════════════════════════════

-- ─── 1. Documentos emitidos ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.documentos_venta (
  id             UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  cotizacion_id  UUID REFERENCES public.cotizaciones(id) ON DELETE RESTRICT,
  cliente_id     UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
  tipo           SMALLINT NOT NULL CHECK (tipo IN (33, 34, 39, 61)),
  folio          TEXT NOT NULL CHECK (btrim(folio) <> ''),           -- el N° que da el SII
  fecha          DATE NOT NULL,
  neto           NUMERIC(14,0) NOT NULL DEFAULT 0 CHECK (neto >= 0),
  exento         NUMERIC(14,0) NOT NULL DEFAULT 0 CHECK (exento >= 0),
  iva            NUMERIC(14,0) NOT NULL DEFAULT 0 CHECK (iva >= 0),
  total          NUMERIC(14,0) NOT NULL CHECK (total > 0),
  glosa          TEXT,                                                -- lo que dice el documento
  referencia_id  UUID REFERENCES public.documentos_venta(id) ON DELETE RESTRICT,   -- nota de crédito: a qué documento
  cod_ref        SMALLINT CHECK (cod_ref IN (1, 3)),                  -- 1 = anula · 3 = corrige el monto
  oc             TEXT,                                                -- orden de compra del cliente
  hes            TEXT,                                                -- hoja de entrada de servicio
  origen         TEXT NOT NULL DEFAULT 'sii' CHECK (origen IN ('sii', 'openfactura', 'anterior')),
  pdf_path       TEXT,                                                -- en el bucket «dte»
  created_by     UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT documentos_venta_cuadra CHECK (total = neto + exento + iva),
  CONSTRAINT documentos_venta_folio UNIQUE (tipo, folio)
);
CREATE INDEX IF NOT EXISTS idx_documentos_venta_cotizacion ON public.documentos_venta(cotizacion_id);
CREATE INDEX IF NOT EXISTS idx_documentos_venta_fecha ON public.documentos_venta(fecha DESC);
CREATE INDEX IF NOT EXISTS idx_documentos_venta_referencia ON public.documentos_venta(referencia_id) WHERE referencia_id IS NOT NULL;

-- ─── 2. Reglas ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.documentos_venta_reglas()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.documentos_venta; v_otras NUMERIC;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.origen := OLD.origen; NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at;
  END IF;
  NEW.folio := btrim(NEW.folio);
  IF NEW.cliente_id IS NULL AND NEW.cotizacion_id IS NOT NULL THEN
    NEW.cliente_id := (SELECT cliente_id FROM public.cotizaciones WHERE id = NEW.cotizacion_id);
  END IF;
  IF NEW.origen = 'anterior' THEN RETURN NEW; END IF;   -- lo traído de «Por facturar» queda como estaba

  IF NEW.folio !~ '^[0-9]{1,10}$' THEN
    RAISE EXCEPTION 'El N° del documento son solo números: el folio que da el SII.' USING ERRCODE = '23514';
  END IF;
  IF NEW.fecha > (NOW() AT TIME ZONE 'America/Santiago')::DATE THEN
    RAISE EXCEPTION 'La fecha del documento no puede ser futura.' USING ERRCODE = '23514';
  END IF;
  IF NEW.cotizacion_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cotizaciones WHERE id = NEW.cotizacion_id AND estado = 'Aprobada') THEN
    RAISE EXCEPTION 'Se factura un trabajo: una cotización aprobada.' USING ERRCODE = '23514';
  END IF;
  IF NEW.tipo = 34 AND (NEW.neto > 0 OR NEW.iva > 0) THEN
    RAISE EXCEPTION 'Una factura exenta no lleva IVA.' USING ERRCODE = '23514';
  END IF;
  IF NEW.tipo IN (33, 39) AND NEW.neto <= 0 THEN
    RAISE EXCEPTION 'Una factura o boleta afecta lleva monto neto (si no lleva IVA, es exenta).' USING ERRCODE = '23514';
  END IF;

  IF NEW.tipo <> 61 THEN
    IF NEW.referencia_id IS NOT NULL OR NEW.cod_ref IS NOT NULL THEN
      RAISE EXCEPTION 'Solo la nota de crédito hace referencia a otro documento.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  -- Nota de crédito: contra una factura o boleta del mismo trabajo, sin pasarse de lo que queda.
  SELECT * INTO r FROM public.documentos_venta WHERE id = NEW.referencia_id;
  IF NOT FOUND OR r.tipo = 61 THEN
    RAISE EXCEPTION 'La nota de crédito va contra una factura o boleta.' USING ERRCODE = '23514';
  END IF;
  IF NEW.cod_ref IS NULL THEN
    RAISE EXCEPTION 'Indica si la nota de crédito anula el documento o corrige su monto.' USING ERRCODE = '23514';
  END IF;
  IF r.cotizacion_id IS DISTINCT FROM NEW.cotizacion_id THEN
    RAISE EXCEPTION 'La nota de crédito es del mismo trabajo que el documento que corrige.' USING ERRCODE = '23514';
  END IF;
  IF NEW.fecha < r.fecha THEN
    RAISE EXCEPTION 'La nota de crédito no puede ser anterior al documento que corrige.' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(SUM(total), 0) INTO v_otras FROM public.documentos_venta WHERE referencia_id = r.id AND id <> NEW.id;
  IF v_otras + NEW.total > r.total THEN
    RAISE EXCEPTION 'La nota de crédito no puede ser mayor que lo que queda del documento (%).', public.clp(r.total - v_otras) USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.documentos_venta_reglas() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_documentos_venta_reglas ON public.documentos_venta;
CREATE TRIGGER trg_documentos_venta_reglas BEFORE INSERT OR UPDATE ON public.documentos_venta
  FOR EACH ROW EXECUTE FUNCTION public.documentos_venta_reglas();

-- ─── 3. Permisos ──────────────────────────────────────────────────────────────────────────
ALTER TABLE public.documentos_venta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.documentos_venta FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.documentos_venta TO authenticated;
DROP POLICY IF EXISTS documentos_venta_ver ON public.documentos_venta;
CREATE POLICY documentos_venta_ver ON public.documentos_venta FOR SELECT TO authenticated
  USING ((SELECT public.tiene_alguno(ARRAY['facturacion.ver','facturacion.gestionar','compras.ver','compras.gestionar'])));
-- A mano solo se anota lo emitido en el portal del SII (lo de OpenFactura lo anota el servidor).
DROP POLICY IF EXISTS documentos_venta_anotar ON public.documentos_venta;
CREATE POLICY documentos_venta_anotar ON public.documentos_venta FOR INSERT TO authenticated
  WITH CHECK (origen = 'sii' AND (SELECT public.tiene_permiso('facturacion.gestionar')));
DROP POLICY IF EXISTS documentos_venta_corregir ON public.documentos_venta;
CREATE POLICY documentos_venta_corregir ON public.documentos_venta FOR UPDATE TO authenticated
  USING (origen = 'sii' AND (SELECT public.tiene_permiso('facturacion.gestionar')))
  WITH CHECK (origen = 'sii' AND (SELECT public.tiene_permiso('facturacion.gestionar')));
DROP POLICY IF EXISTS documentos_venta_borrar ON public.documentos_venta;
CREATE POLICY documentos_venta_borrar ON public.documentos_venta FOR DELETE TO authenticated
  USING (origen = 'sii' AND (SELECT public.tiene_permiso('facturacion.gestionar')));

DROP TRIGGER IF EXISTS trg_auditoria ON public.documentos_venta;
CREATE TRIGGER trg_auditoria AFTER INSERT OR UPDATE OR DELETE ON public.documentos_venta
  FOR EACH ROW EXECUTE FUNCTION public.auditar();

-- ─── 4. El PDF de lo emitido en el portal (el de OpenFactura lo sube el servidor) ──────────
DROP POLICY IF EXISTS "dte_pdf_subir" ON storage.objects;
CREATE POLICY "dte_pdf_subir" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'dte' AND name LIKE 'sii/%' AND (SELECT public.tiene_permiso('facturacion.gestionar')));
DROP POLICY IF EXISTS "dte_pdf_borrar" ON storage.objects;
CREATE POLICY "dte_pdf_borrar" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'dte' AND name LIKE 'sii/%' AND (SELECT public.tiene_permiso('facturacion.gestionar')));

-- ─── 5. El plan de cobro es una guía: lo que se factura son los abonos ─────────────────────
ALTER TABLE public.ajustes_cotizacion ADD COLUMN IF NOT EXISTS cobros_por_plan BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public._por_facturar_segun_modo()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Sin fila no hay aviso: _cot_generar_cobros solo avisa lo que de verdad insertó.
  IF NEW.hito IS NOT NULL AND NOT COALESCE((SELECT cobros_por_plan FROM public.ajustes_cotizacion WHERE id = 1), FALSE) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public._por_facturar_segun_modo() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_por_facturar_segun_modo ON public.por_facturar;
CREATE TRIGGER trg_por_facturar_segun_modo BEFORE INSERT ON public.por_facturar
  FOR EACH ROW EXECUTE FUNCTION public._por_facturar_segun_modo();

-- ─── 6. Las facturas ya anotadas en «Por facturar» pasan a documentos_venta ────────────────
-- Neto, exento e IVA en la misma proporción que la cotización (igual que desglosarCobro en
-- lib/contabilidad.ts); sin cotización, todo afecto al 19 %. Una factura que cubrió dos cobros
-- del mismo trabajo queda como un solo documento.
CREATE OR REPLACE FUNCTION public._desglose_venta(p_monto NUMERIC, p_sub NUMERIC, p_iva NUMERIC, p_total NUMERIC,
  OUT neto NUMERIC, OUT exento NUMERIC, OUT iva NUMERIC, OUT total NUMERIC)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v_exento NUMERIC;
BEGIN
  total := round(p_monto);
  IF COALESCE(p_total, 0) <= 0 THEN
    neto := round(total / 1.19); iva := total - neto; exento := 0;
    RETURN;
  END IF;
  iva := round(total * COALESCE(p_iva, 0) / p_total);
  v_exento := GREATEST(0, COALESCE(p_sub, 0) - COALESCE(p_iva, 0) / 0.19);
  exento := CASE WHEN v_exento >= 1 THEN LEAST(total - iva, round(total * v_exento / p_total)) ELSE 0 END;
  neto := total - iva - exento;
END $$;
REVOKE EXECUTE ON FUNCTION public._desglose_venta(NUMERIC, NUMERIC, NUMERIC, NUMERIC) FROM PUBLIC, anon, authenticated;

INSERT INTO public.documentos_venta (cotizacion_id, cliente_id, tipo, folio, fecha, neto, exento, iva, total, glosa, origen, pdf_path, created_at)
SELECT (array_agg(x.cotizacion_id))[1], (array_agg(x.cliente_id))[1], x.tipo, x.folio, min(x.fecha),
       sum(x.neto), sum(x.exento), sum(x.iva), sum(x.total), string_agg(x.descripcion, ' · '), 'anterior', max(x.dte_pdf), min(x.created_at)
FROM (
  SELECT f.cotizacion_id, f.cliente_id, f.descripcion, f.dte_pdf, f.created_at,
         CASE WHEN f.dte_tipo = 34 THEN 34 ELSE 33 END AS tipo,
         COALESCE(NULLIF(btrim(f.dte_folio), ''), NULLIF(btrim(f.numero_factura), ''), 'S/N-' || left(f.id::TEXT, 8)) AS folio,
         COALESCE(f.fecha_factura, f.created_at::DATE) AS fecha,
         CASE WHEN f.dte_tipo = 34 THEN 0 ELSE d.neto END AS neto,
         CASE WHEN f.dte_tipo = 34 THEN d.total ELSE d.exento END AS exento,
         CASE WHEN f.dte_tipo = 34 THEN 0 ELSE d.iva END AS iva,
         d.total
  FROM public.por_facturar f
  LEFT JOIN public.cotizaciones c ON c.id = f.cotizacion_id
  CROSS JOIN LATERAL public._desglose_venta(f.monto, c.subtotal, c.iva, c.total) d
  WHERE f.etapa = 'facturado' AND round(COALESCE(f.monto, 0)) > 0
) x
GROUP BY x.tipo, x.folio
ON CONFLICT ON CONSTRAINT documentos_venta_folio DO NOTHING;
