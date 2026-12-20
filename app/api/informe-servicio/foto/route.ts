// POST /api/informe-servicio/foto (form-data «archivo»: una foto) → { descripcion }: lo que se ve, en
// una frase corta, como propuesta para el pie de la foto en un informe de servicio (fase 34).

import { NextResponse } from 'next/server';
import { sesionConPermisos, tienePermiso, noAutorizado, sinPermiso } from '@/lib/authServidor';
import { leerArchivoJSON } from '@/lib/ia';
import { archivoDelFormulario, errorDeLectura } from '@/lib/leerDocumentoServidor';
import { imprimible } from '@/lib/informeServicio';
import { ESQUEMA_FOTO, SISTEMA_FOTO } from '@/lib/informeServicioIA';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  const ses = await sesionConPermisos(req);
  if (!ses) return noAutorizado();
  if (!tienePermiso(ses.permisos, 'informes.crear')) return sinPermiso();
  const archivo = await archivoDelFormulario(await req.formData().catch(() => null));
  if (archivo instanceof NextResponse) return archivo;
  try {
    const r = await leerArchivoJSON<{ descripcion?: unknown }>({ system: SISTEMA_FOTO, user: 'Describe esta foto.', schema: ESQUEMA_FOTO, archivo, maxTokens: 300 });
    return NextResponse.json({ descripcion: typeof r?.descripcion === 'string' ? imprimible(r.descripcion).trim().replace(/\.$/, '').slice(0, 160) : '' });
  } catch (e) {
    return errorDeLectura(e);
  }
}
