-- Pruebas de la fase 34 (informes de servicio): quién los ve, crea, edita y borra; que uno terminado
-- no se edita y al volver a abrirlo se borra la firma; el aviso; la auditoría sin ruido del guardado
-- automático; y las fotos, que las ve solo quien ve el informe. Datos inventados.
\set ON_ERROR_STOP 0
\set QUIET 1
CREATE TEMP TABLE r (n SERIAL, ok BOOLEAN, txt TEXT);
GRANT ALL ON r TO authenticated; GRANT ALL ON SEQUENCE r_n_seq TO authenticated;
CREATE OR REPLACE FUNCTION pg_temp.como(uid TEXT) RETURNS VOID LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', uid, false); $$;
\set CESAR '11111111-1111-1111-1111-111111111111'
\set JOAQUIN '22222222-2222-2222-2222-222222222222'
\set INF 'f3400000-0000-0000-0000-000000000001'
\set AJENO 'f3400000-0000-0000-0000-000000000002'
SELECT set_config('request.jwt.claim.sub', '', false);
INSERT INTO public.usuario_roles (usuario_id, rol_id) SELECT :'CESAR', id FROM public.roles WHERE clave = 'admin' ON CONFLICT DO NOTHING;
-- Joaquín, con un rol que solo hace informes (sin informes.ver).
DELETE FROM public.usuario_roles WHERE usuario_id = :'JOAQUIN';
INSERT INTO public.roles (id, clave, nombre, permisos) VALUES ('f3400000-0000-0000-0000-0000000000aa', 'prueba_informes', 'Prueba informes', ARRAY['informes.crear']);
INSERT INTO public.usuario_roles (usuario_id, rol_id) VALUES (:'JOAQUIN', 'f3400000-0000-0000-0000-0000000000aa');
DELETE FROM public.notificaciones WHERE tipo = 'informe_servicio';

-- ═══ 1. Roles base ═══
INSERT INTO r (ok, txt) SELECT bool_and(permisos @> ARRAY['informes.ver','informes.crear']) AND count(*) = 3,
  'Comercial, administrativo y técnico ven y hacen informes' FROM public.roles WHERE clave IN ('comercial','administrativo','tecnico');
INSERT INTO r (ok, txt) SELECT permisos @> ARRAY['informes.ver'] AND NOT permisos @> ARRAY['informes.crear'],
  'Solo lectura los ve, pero no los hace' FROM public.roles WHERE clave = 'solo_lectura';

-- ═══ 2. Crear y ver ═══
SELECT pg_temp.como(:'CESAR');
SET ROLE authenticated;
INSERT INTO public.informes_servicio (id, tipo, cliente_nombre) VALUES (:'AJENO', 'correctivo', 'Cliente de prueba');
RESET ROLE;
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO public.informes_servicio (id, titulo, cliente_nombre, puntos)
VALUES (:'INF', 'Revisión de tablero', 'Cliente de prueba', '[{"id":"a","nota":"tablero sin tapa"}]');
INSERT INTO r (ok, txt) SELECT created_by = :'JOAQUIN' AND tecnico_id = :'JOAQUIN' AND folio >= 20 AND estado = 'borrador',
  'El informe nuevo queda a nombre de quien lo crea, en borrador y con folio desde el 20 (' || folio || ')' FROM public.informes_servicio WHERE id = :'INF';
INSERT INTO r (ok, txt) SELECT responsable_nombre IS NOT NULL, 'Copia el nombre del responsable desde su cuenta' FROM public.informes_servicio WHERE id = :'INF';
INSERT INTO r (ok, txt) SELECT count(*) = 1, 'Sin informes.ver, ve solo los suyos (' || count(*) || ')' FROM public.informes_servicio;
UPDATE public.informes_servicio SET titulo = 'cambiado' WHERE id = :'AJENO';
DO $$ BEGIN
  INSERT INTO public.informes_servicio (cliente_nombre, created_by) VALUES ('X', '11111111-1111-1111-1111-111111111111');
  INSERT INTO r (ok, txt) VALUES (FALSE, 'No se crea un informe a nombre de otra persona');
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'No se crea un informe a nombre de otra persona');
END $$;
RESET ROLE;
INSERT INTO r (ok, txt) SELECT titulo = '', 'Tampoco edita el de otra persona' FROM public.informes_servicio WHERE id = :'AJENO';

-- ═══ 3. Fotos: las ve y sube quien ve el informe ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
INSERT INTO storage.objects (bucket_id, name) VALUES ('levantamientos-fotos', 'informes/' || :'INF' || '/1.jpg');
INSERT INTO r (ok, txt) SELECT count(*) = 1, 'Sube y ve las fotos de su informe' FROM storage.objects WHERE name LIKE 'informes/%';
DO $$ BEGIN
  INSERT INTO storage.objects (bucket_id, name) VALUES ('levantamientos-fotos', 'informes/f3400000-0000-0000-0000-000000000002/1.jpg');
  INSERT INTO r (ok, txt) VALUES (FALSE, 'No sube fotos al informe de otra persona');
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'No sube fotos al informe de otra persona');
END $$;
DO $$ BEGIN
  INSERT INTO storage.objects (bucket_id, name) VALUES ('levantamientos-fotos', 'informes/cualquiera/1.jpg');
  INSERT INTO r (ok, txt) VALUES (FALSE, 'No sube fotos a una carpeta que no es de un informe');
EXCEPTION WHEN insufficient_privilege THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'No sube fotos a una carpeta que no es de un informe');
END $$;
RESET ROLE;

-- ═══ 4. Terminar, aviso y candado ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
UPDATE public.informes_servicio SET notas_cierre = 'guardado automático' WHERE id = :'INF';
UPDATE public.informes_servicio SET estado = 'terminado', recibido_por = 'Quien recibe', firma_path = 'informes/x/firma.png', firmado_at = NOW() WHERE id = :'INF';
INSERT INTO r (ok, txt) SELECT terminado_at IS NOT NULL AND modificado_por = :'JOAQUIN', 'Al terminar queda la fecha y quién lo hizo'
  FROM public.informes_servicio WHERE id = :'INF';
DO $$ BEGIN
  UPDATE public.informes_servicio SET titulo = 'otro' WHERE id = 'f3400000-0000-0000-0000-000000000001';
  INSERT INTO r (ok, txt) VALUES (FALSE, 'Terminado no se edita');
EXCEPTION WHEN check_violation THEN INSERT INTO r (ok, txt) VALUES (TRUE, 'Terminado no se edita');
END $$;
DELETE FROM public.informes_servicio WHERE id = :'INF';
DELETE FROM storage.objects WHERE name LIKE 'informes/%';
INSERT INTO r (ok, txt) SELECT count(*) = 1, 'Terminado no se borra' FROM public.informes_servicio WHERE id = :'INF';
INSERT INTO r (ok, txt) SELECT count(*) = 1, 'Ni sus fotos' FROM storage.objects WHERE name LIKE 'informes/%';
RESET ROLE;
-- (En la base de pruebas hay más personas con el permiso: las de las fases anteriores.)
INSERT INTO r (ok, txt) SELECT count(*) = count(DISTINCT usuario_id) AND bool_or(usuario_id = :'CESAR') AND bool_and(usuario_id <> :'JOAQUIN'
  AND EXISTS (SELECT 1 FROM public.usuario_roles ur JOIN public.roles ro ON ro.id = ur.rol_id
              WHERE ur.usuario_id = n.usuario_id AND ur.activo AND ro.activo AND ro.permisos && ARRAY['*', 'informes.ver'])
  AND titulo LIKE 'Informe listo: IT-%Revisión de tablero' AND cuerpo = 'Cliente de prueba · firmado por el cliente' AND url = '/informes/' || :'INF'),
  'Avisa una vez a cada persona que ve los informes, no a quien lo terminó (' || count(*) || ')' FROM public.notificaciones n WHERE tipo = 'informe_servicio';
INSERT INTO r (ok, txt) SELECT count(*) = 2, 'La auditoría anota crear y terminar, no el guardado automático (' || count(*) || ')'
  FROM public.auditoria WHERE tabla = 'informes_servicio' AND registro_id = :'INF';

-- Borrar la ficha del cliente no choca con el candado: el nombre queda en el informe.
INSERT INTO public.clientes (id, nombre_cliente, rut) VALUES ('f3400000-0000-0000-0000-0000000000cc', 'Cliente a borrar', '11.111.111-1');
INSERT INTO public.informes_servicio (id, cliente_id, cliente_nombre, estado)
VALUES ('f3400000-0000-0000-0000-000000000003', 'f3400000-0000-0000-0000-0000000000cc', 'Cliente a borrar', 'terminado');
DELETE FROM public.clientes WHERE id = 'f3400000-0000-0000-0000-0000000000cc';
INSERT INTO r (ok, txt) SELECT cliente_id IS NULL AND cliente_nombre = 'Cliente a borrar', 'Al borrar el cliente, el informe terminado conserva su nombre'
  FROM public.informes_servicio WHERE id = 'f3400000-0000-0000-0000-000000000003';
-- Tampoco cambia si después el responsable edita su cuenta.
CREATE TEMP TABLE antes AS SELECT nombre FROM public.profiles WHERE id = :'JOAQUIN';
UPDATE public.profiles SET nombre = 'Otro nombre' WHERE id = :'JOAQUIN';
UPDATE public.informes_servicio SET cotizacion_id = NULL WHERE id = :'INF';
INSERT INTO r (ok, txt) SELECT i.responsable_nombre = a.nombre, 'Terminado conserva el nombre del responsable' FROM public.informes_servicio i, antes a WHERE i.id = :'INF';
UPDATE public.profiles SET nombre = (SELECT nombre FROM antes) WHERE id = :'JOAQUIN';

-- ═══ 5. Volver a abrir ═══
SELECT pg_temp.como(:'JOAQUIN');
SET ROLE authenticated;
UPDATE public.informes_servicio SET estado = 'borrador' WHERE id = :'INF';
INSERT INTO r (ok, txt) SELECT firma_path IS NULL AND firmado_at IS NULL AND terminado_at IS NULL AND recibido_por = 'Quien recibe',
  'Al volver a abrirlo se borra la firma (firmó otra versión)' FROM public.informes_servicio WHERE id = :'INF';
DELETE FROM storage.objects WHERE name LIKE 'informes/%';
DELETE FROM public.informes_servicio WHERE id = :'INF';
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Un borrador propio sí se borra' FROM public.informes_servicio WHERE id = :'INF';
RESET ROLE;
INSERT INTO r (ok, txt) SELECT count(*) = 0, 'Y sus fotos también' FROM storage.objects WHERE name LIKE 'informes/%';

DELETE FROM public.informes_servicio WHERE id::TEXT LIKE 'f3400000%';
DELETE FROM public.usuario_roles WHERE rol_id = 'f3400000-0000-0000-0000-0000000000aa';
DELETE FROM public.roles WHERE id = 'f3400000-0000-0000-0000-0000000000aa';

SELECT CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' ' || n || '. ' || txt FROM r ORDER BY n;
SELECT count(*) FILTER (WHERE ok) || ' OK / ' || count(*) FILTER (WHERE NOT ok) || ' fallas' FROM r;
