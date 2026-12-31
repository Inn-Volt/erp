-- ════════════════════════════════════════════════════════════════════════════
-- Fase 33: una sola empresa emisora, con los datos de INNVOLT SpA.
--   INNVOLT SpA se constituyó el 13-12-2026 en el Registro de Empresas y Sociedades: RUT
--   78.577.032-3, domicilio en Puente Alto. El teléfono y el correo son los de innvolt.cl.
--   1. Queda una sola emisora: la que usan más cotizaciones (si empatan, la más antigua). Las
--      cotizaciones y las cuentas que apuntaban a otra pasan a ella; si le falta la cuenta bancaria,
--      el logo o los textos, los toma de las otras; las otras se borran.
--   2. Le pone los datos nuevos (y a la copia que guarda configuracion_empresa).
--   3. La base no deja crear una segunda emisora.
-- Requiere el esquema base y la fase 1. Se puede volver a correr, pero repone estos datos: si después
-- cambias algo en Configuración → Datos de la empresa (la dirección, la cuenta), no la corras de nuevo.
-- ════════════════════════════════════════════════════════════════════════════

DO $$
DECLARE v_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.empresas) THEN
    INSERT INTO public.empresas (nombre) VALUES ('INNVOLT SpA');
  END IF;

  SELECT e.id INTO v_id FROM public.empresas e
   ORDER BY (SELECT count(*) FROM public.cotizaciones c WHERE c.empresa_id = e.id) DESC, e.created_at NULLS LAST, e.id
   LIMIT 1;

  -- Lo que le falte a la que queda, de las otras (la cuenta bancaria va completa, de una sola).
  UPDATE public.empresas k SET
    slogan = COALESCE(NULLIF(trim(k.slogan), ''), (SELECT x.slogan FROM public.empresas x
      WHERE x.id <> k.id AND NULLIF(trim(x.slogan), '') IS NOT NULL ORDER BY x.created_at LIMIT 1)),
    logo_url = COALESCE(NULLIF(trim(k.logo_url), ''), (SELECT x.logo_url FROM public.empresas x
      WHERE x.id <> k.id AND NULLIF(trim(x.logo_url), '') IS NOT NULL ORDER BY x.created_at LIMIT 1)),
    texto_importante = COALESCE(NULLIF(trim(k.texto_importante), ''), (SELECT x.texto_importante FROM public.empresas x
      WHERE x.id <> k.id AND NULLIF(trim(x.texto_importante), '') IS NOT NULL ORDER BY x.created_at LIMIT 1))
   WHERE k.id = v_id;
  UPDATE public.empresas k SET banco = o.banco, tipo_cuenta = o.tipo_cuenta, cuenta_bancaria = o.cuenta_bancaria
    FROM (SELECT x.banco, x.tipo_cuenta, x.cuenta_bancaria FROM public.empresas x
           WHERE x.id <> v_id AND NULLIF(trim(x.cuenta_bancaria), '') IS NOT NULL ORDER BY x.created_at LIMIT 1) o
   WHERE k.id = v_id AND NULLIF(trim(k.cuenta_bancaria), '') IS NULL;

  -- Las cotizaciones (también las enviadas: en el SQL Editor no rige el candado del borrador) y las
  -- cuentas pasan a la que queda. Sin esto, al borrar las otras quedarían sin emisora.
  UPDATE public.cotizaciones SET empresa_id = v_id WHERE empresa_id IS NOT NULL AND empresa_id <> v_id;
  -- Solo si hay a quién cambiar: en un servidor nuevo, sin cuentas, hasta un UPDATE vacío choca con
  -- la regla de «al menos un Administrador» (fase 1).
  IF EXISTS (SELECT 1 FROM public.profiles WHERE empresa_id IS NOT NULL AND empresa_id <> v_id) THEN
    UPDATE public.profiles SET empresa_id = v_id WHERE empresa_id IS NOT NULL AND empresa_id <> v_id;
  END IF;
  DELETE FROM public.empresas WHERE id <> v_id;

  UPDATE public.empresas SET
    nombre = 'INNVOLT SpA', rut = '78.577.032-3',
    giro = 'Asesorías e instalaciones eléctricas',
    direccion = 'Puente Alto, Región Metropolitana',
    telefono = '+56 9 2013 2193', email = 'innvolt@innvolt.cl', website = 'www.innvolt.cl'
   WHERE id = v_id;
  UPDATE public.configuracion_empresa SET
    nombre = 'INNVOLT SpA', rut = '78.577.032-3',
    giro = 'Asesorías e instalaciones eléctricas',
    direccion = 'Puente Alto, Región Metropolitana',
    telefono = '+56 9 2013 2193', email = 'innvolt@innvolt.cl', web = 'www.innvolt.cl';
END $$;

-- Una sola emisora: un segundo INSERT choca con este índice (todas las filas tienen la misma clave).
CREATE UNIQUE INDEX IF NOT EXISTS empresas_una_sola ON public.empresas ((TRUE));
