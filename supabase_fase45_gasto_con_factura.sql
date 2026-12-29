-- ═══════════════════════════════════════════════════════════════════════════
-- Fase 45: rendir un gasto con factura.
--   1. gastos.factura guarda lo de la factura (proveedor, RUT, N°, neto e IVA) y la base crea sola la
--      compra (gastos.compra_id): el IVA queda en el libro de compras y a la persona se le debe el total.
--   2. Ese gasto cuenta una sola vez, como compra (el neto): los resultados de trabajos y proyectos no
--      lo suman de nuevo como gasto.
--   3. Esa compra se corrige o se borra desde el gasto, para que siempre cuadre con lo que se debe.
--   4. Quien ve las compras abre también la factura que se adjuntó al rendir.
-- Requiere las fases 15, 19, 20, 25 y 44 (si se vuelve a correr la 20 o la 25, correr esta después). Idempotente.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.gastos ADD COLUMN IF NOT EXISTS factura   JSONB;
ALTER TABLE public.gastos ADD COLUMN IF NOT EXISTS compra_id UUID REFERENCES public.compras(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_gastos_compra ON public.gastos(compra_id) WHERE compra_id IS NOT NULL;

-- ─── 1. La compra sigue al gasto ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.gastos_factura()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prov TEXT; v_rut TEXT; v_folio TEXT; v_neto NUMERIC; v_iva NUMERIC; v_tipo TEXT; v_categoria TEXT; v_costo TEXT; v_proyecto UUID;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.compra_id := NULL;
  ELSIF pg_trigger_depth() > 1 AND OLD.compra_id IS NOT NULL AND NEW.compra_id IS NULL THEN
    NEW.factura := NULL;   -- se borró la compra: queda como un gasto común
    RETURN NEW;
  ELSE
    NEW.compra_id := OLD.compra_id;   -- el enlace solo lo pone la base
  END IF;
  IF NEW.factura IS NULL THEN NEW.compra_id := NULL; RETURN NEW; END IF;   -- la compra que tenía se borra después (gastos_factura_quitar)
  IF TG_OP = 'UPDATE' AND NEW.compra_id IS NOT NULL
     AND (NEW.factura, NEW.monto, NEW.fecha, NEW.categoria, NEW.descripcion, NEW.cotizacion_id, NEW.proyecto_id, NEW.ot_id, NEW.partida_id, NEW.boleta_path)
         IS NOT DISTINCT FROM
         (OLD.factura, OLD.monto, OLD.fecha, OLD.categoria, OLD.descripcion, OLD.cotizacion_id, OLD.proyecto_id, OLD.ot_id, OLD.partida_id, OLD.boleta_path) THEN
    RETURN NEW;
  END IF;

  v_prov := trim(COALESCE(NEW.factura->>'proveedor', ''));
  v_rut := regexp_replace(upper(COALESCE(NEW.factura->>'rut', '')), '[^0-9K]', '', 'g');
  v_folio := trim(COALESCE(NEW.factura->>'folio', ''));
  v_neto := round(COALESCE((NEW.factura->>'neto')::NUMERIC, 0));
  v_iva := round(COALESCE((NEW.factura->>'iva')::NUMERIC, 0));
  IF v_prov = '' OR v_folio = '' OR NOT public.rut_valido(v_rut) THEN
    RAISE EXCEPTION 'A la factura le falta el proveedor, su RUT o el número.' USING ERRCODE = '23514';
  END IF;
  IF COALESCE(NEW.boleta_path, '') = '' THEN RAISE EXCEPTION 'Agrega la factura, con foto o archivo.' USING ERRCODE = '23514'; END IF;
  IF v_neto < 0 OR v_iva < 0 OR v_neto + v_iva > round(NEW.monto) OR abs(v_iva - v_neto * 0.19) > 2 THEN
    RAISE EXCEPTION 'El neto y el IVA de la factura no calzan con el total.' USING ERRCODE = '23514';
  END IF;
  v_tipo := CASE WHEN v_neto = 0 THEN 'factura_exenta' ELSE 'factura' END;
  IF EXISTS (SELECT 1 FROM public.compras k WHERE k.id IS DISTINCT FROM NEW.compra_id AND k.tipo_doc IN ('factura', 'factura_exenta')
             AND upper(regexp_replace(COALESCE(k.proveedor_rut, ''), '[^0-9kK]', '', 'g')) = v_rut AND upper(trim(k.folio)) = upper(v_folio)) THEN
    RAISE EXCEPTION 'La factura % de % ya está en Compras. Si la pagaste tú, pide que la saquen de ahí y ríndela de nuevo.', v_folio, v_prov USING ERRCODE = '23514';
  END IF;
  v_categoria := CASE WHEN NEW.categoria = 'materiales' THEN 'Materiales eléctricos' WHEN NEW.categoria = 'herramientas' THEN 'Herramientas'
                      WHEN NEW.categoria IN ('combustible', 'peaje', 'estacionamiento', 'transporte') THEN 'Combustible y traslado' ELSE 'Otro' END;
  v_costo := CASE WHEN NEW.categoria = 'materiales' THEN 'material' ELSE 'operacion' END;
  v_proyecto := COALESCE(NEW.proyecto_id, (SELECT proyecto_id FROM public.ordenes_trabajo WHERE id = NEW.ot_id));

  IF NEW.compra_id IS NULL THEN
    INSERT INTO public.compras (fecha, tipo_doc, folio, proveedor_rut, proveedor_nombre, neto, exento, iva, total, categoria, descripcion,
                                cotizacion_id, proyecto_id, partida_id, tipo_costo, pagada, fecha_pago, archivo_path, created_by)
    VALUES (NEW.fecha, v_tipo, v_folio, NEW.factura->>'rut', v_prov, v_neto, NEW.monto - v_neto - v_iva, v_iva, NEW.monto, v_categoria, NEW.descripcion,
            NEW.cotizacion_id, v_proyecto, NEW.partida_id, v_costo, TRUE, NEW.fecha, NEW.boleta_path, NEW.usuario_id)
    RETURNING id INTO NEW.compra_id;
  ELSE
    UPDATE public.compras SET fecha = NEW.fecha, tipo_doc = v_tipo, folio = v_folio, proveedor_rut = NEW.factura->>'rut', proveedor_nombre = v_prov,
           neto = v_neto, exento = NEW.monto - v_neto - v_iva, iva = v_iva, total = NEW.monto, categoria = v_categoria, descripcion = NEW.descripcion,
           cotizacion_id = NEW.cotizacion_id, proyecto_id = v_proyecto, partida_id = NEW.partida_id, tipo_costo = v_costo,
           fecha_pago = NEW.fecha, archivo_path = NEW.boleta_path
     WHERE id = NEW.compra_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.gastos_factura() FROM PUBLIC, anon, authenticated;
-- Va después de trg_gastos_reglas (corren por orden alfabético), que revisa el destino y pone el trabajo del informe.
DROP TRIGGER IF EXISTS trg_gastos_sigue_factura ON public.gastos;
CREATE TRIGGER trg_gastos_sigue_factura BEFORE INSERT OR UPDATE ON public.gastos
  FOR EACH ROW EXECUTE FUNCTION public.gastos_factura();

-- Se borró el gasto, o al final era una boleta: su compra se va con él.
CREATE OR REPLACE FUNCTION public.gastos_factura_quitar()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.compra_id IS NOT DISTINCT FROM OLD.compra_id THEN RETURN NULL; END IF;
  DELETE FROM public.compras WHERE id = OLD.compra_id;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.gastos_factura_quitar() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_gastos_factura_quitar ON public.gastos;
CREATE TRIGGER trg_gastos_factura_quitar AFTER UPDATE OR DELETE ON public.gastos
  FOR EACH ROW WHEN (OLD.compra_id IS NOT NULL) EXECUTE FUNCTION public.gastos_factura_quitar();

-- ─── 2. Esa compra se corrige desde el gasto ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.compras_de_gasto()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND pg_trigger_depth() = 1 AND EXISTS (SELECT 1 FROM public.gastos WHERE compra_id = OLD.id) THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Esta factura la rindió alguien del equipo: se borra desde Gastos.' USING ERRCODE = '23514';
    ELSIF (NEW.fecha, NEW.tipo_doc, NEW.folio, NEW.proveedor_rut, NEW.proveedor_nombre, NEW.neto, NEW.exento, NEW.iva, NEW.total,
           NEW.cotizacion_id, NEW.proyecto_id, NEW.pagada, NEW.fecha_pago, NEW.archivo_path)
          IS DISTINCT FROM
          (OLD.fecha, OLD.tipo_doc, OLD.folio, OLD.proveedor_rut, OLD.proveedor_nombre, OLD.neto, OLD.exento, OLD.iva, OLD.total,
           OLD.cotizacion_id, OLD.proyecto_id, OLD.pagada, OLD.fecha_pago, OLD.archivo_path) THEN
      RAISE EXCEPTION 'Esta factura la rindió alguien del equipo: se corrige desde Gastos.' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.compras_de_gasto() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_compras_de_gasto ON public.compras;
CREATE TRIGGER trg_compras_de_gasto BEFORE UPDATE OR DELETE ON public.compras
  FOR EACH ROW EXECUTE FUNCTION public.compras_de_gasto();

-- ─── 3. La factura adjunta (se guarda con las boletas) la abre también quien ve las compras ───
DROP POLICY IF EXISTS facturas_de_gastos_ver ON storage.objects;
CREATE POLICY facturas_de_gastos_ver ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'ot-archivos' AND name LIKE 'gastos/%' AND (SELECT public.tiene_alguno(ARRAY['compras.ver','compras.gestionar'])));

-- ─── 4. Los resultados: un gasto con factura ya está en las compras ──────────
-- Las vistas de las fases 25 y 20, sin esos gastos.
CREATE OR REPLACE VIEW public.cotizacion_resultado WITH (security_invoker = true) AS
SELECT c.id AS cotizacion_id,
  CASE WHEN c.moneda = 'UF' THEN round(COALESCE(c.subtotal, 0) * COALESCE(c.valor_uf, 0)) ELSE COALESCE(c.subtotal, 0) END AS venta_neta,
  CASE WHEN c.moneda = 'UF' THEN round(COALESCE(c.costo_directo, 0) * COALESCE(c.valor_uf, 0)) ELSE COALESCE(c.costo_directo, 0) END AS costo_cotizado,
  COALESCE((SELECT SUM(g.monto) FROM public.gastos g WHERE g.cotizacion_id = c.id AND g.compra_id IS NULL AND g.estado <> 'rechazado'), 0) AS gastos,
  COALESCE((SELECT SUM(f.monto) FROM public.por_facturar f WHERE f.cotizacion_id = c.id AND f.etapa = 'facturado'), 0) AS facturado,
  COALESCE((SELECT SUM(a.monto) FROM public.abonos a WHERE a.cotizacion_id = c.id), 0)
    + COALESCE((SELECT SUM(f.monto_pagado) FROM public.por_facturar f
                WHERE f.cotizacion_id = c.id AND NOT EXISTS (SELECT 1 FROM public.abonos a WHERE a.origen_por_facturar_id = f.id)), 0) AS cobrado,
  COALESCE((SELECT SUM(f.monto) FROM public.por_facturar f WHERE f.cotizacion_id = c.id AND f.etapa <> 'sin_cobro'), 0) AS por_cobrar_total,
  COALESCE((SELECT SUM(public.costo_compra(k)) FROM public.compras k WHERE k.cotizacion_id = c.id), 0) AS compras,
  COALESCE((SELECT SUM(h.horas) FROM public.horas_trabajo h WHERE h.cotizacion_id = c.id), 0) AS horas,
  COALESCE((SELECT SUM(h.horas * h.costo_hora) FROM public.horas_trabajo h WHERE h.cotizacion_id = c.id), 0) AS costo_horas,
  COALESCE((SELECT SUM(m.costo) FROM public.mano_obra m WHERE m.cotizacion_id = c.id), 0) AS mano_obra
FROM public.cotizaciones c
WHERE c.estado = 'Aprobada';
GRANT SELECT ON public.cotizacion_resultado TO authenticated;

CREATE OR REPLACE VIEW public.proyecto_resumen WITH (security_invoker = true) AS
SELECT p.id AS proyecto_id,
  COALESCE((SELECT SUM(COALESCE(c.total_clp, c.total)) FROM public.cotizaciones c WHERE c.proyecto_id = p.id AND c.estado = 'Aprobada'), 0) AS venta,
  COALESCE((SELECT SUM(COALESCE(c.total_clp, c.total)) FROM public.cotizaciones c WHERE c.proyecto_id = p.id AND c.estado = 'Enviada'), 0) AS por_aprobar,
  COALESCE((SELECT SUM(CASE m.tipo WHEN 'salida' THEN 1 ELSE -1 END * m.cantidad * COALESCE(m.costo_unitario, 0))
            FROM public.movimientos_bodega m JOIN public.ordenes_trabajo o ON o.id = m.ot_id
            WHERE o.proyecto_id = p.id AND m.tipo IN ('salida','entrada') AND m.ot_id IS NOT NULL), 0) AS costo_materiales,
  COALESCE((SELECT SUM(g.monto) FROM public.gastos g
            WHERE g.compra_id IS NULL AND g.estado <> 'rechazado' AND (g.proyecto_id = p.id
               OR g.cotizacion_id IN (SELECT id FROM public.cotizaciones WHERE proyecto_id = p.id)
               OR g.ot_id IN (SELECT id FROM public.ordenes_trabajo WHERE proyecto_id = p.id))), 0) AS gastos,
  (SELECT COUNT(*) FROM public.ordenes_trabajo o WHERE o.proyecto_id = p.id AND o.estado <> 'anulada') AS ots,
  (SELECT COUNT(*) FROM public.ordenes_trabajo o WHERE o.proyecto_id = p.id AND o.estado IN ('ejecutada','cerrada')) AS ots_terminadas,
  COALESCE((SELECT SUM(r.venta_neta) FROM public.cotizacion_resultado r JOIN public.cotizaciones c ON c.id = r.cotizacion_id WHERE c.proyecto_id = p.id), 0) AS venta_neta,
  COALESCE((SELECT SUM(r.costo_cotizado) FROM public.cotizacion_resultado r JOIN public.cotizaciones c ON c.id = r.cotizacion_id WHERE c.proyecto_id = p.id), 0) AS costo_cotizado,
  COALESCE((SELECT SUM(r.cobrado) FROM public.cotizacion_resultado r JOIN public.cotizaciones c ON c.id = r.cotizacion_id WHERE c.proyecto_id = p.id), 0) AS cobrado,
  (SELECT COUNT(*) FROM public.cotizaciones c WHERE c.proyecto_id = p.id AND c.estado = 'Aprobada') AS trabajos,
  (SELECT COUNT(*) FROM public.cotizaciones c WHERE c.proyecto_id = p.id AND c.trabajo_estado = 'terminado') AS trabajos_terminados,
  COALESCE((SELECT SUM(public.costo_compra(k)) FROM public.compras k
            WHERE k.proyecto_id = p.id OR k.cotizacion_id IN (SELECT id FROM public.cotizaciones WHERE proyecto_id = p.id)), 0) AS compras,
  COALESCE((SELECT SUM(h.horas * h.costo_hora) FROM public.horas_trabajo h
            WHERE h.proyecto_id = p.id OR h.cotizacion_id IN (SELECT id FROM public.cotizaciones WHERE proyecto_id = p.id)), 0) AS costo_horas,
  COALESCE((SELECT SUM(m.costo) FROM public.mano_obra m
            WHERE m.proyecto_id = p.id OR m.cotizacion_id IN (SELECT id FROM public.cotizaciones WHERE proyecto_id = p.id)), 0) AS mano_obra
FROM public.proyectos p;
GRANT SELECT ON public.proyecto_resumen TO authenticated;
