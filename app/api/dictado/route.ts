// POST /api/dictado (form-data «audio») → { texto }: de voz a texto, para llenar un informe de servicio
// hablando (fase 34). El audio no se guarda.

import { NextResponse } from 'next/server';
import { sesionConPermisos, tienePermiso, noAutorizado, sinPermiso } from '@/lib/authServidor';
import { hayDictado, transcribir } from '@/lib/ia';
import { VOCABULARIO } from '@/lib/informeServicioIA';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024;
/** Lo que graba cada navegador: Chrome y Android, webm; iPhone, mp4. */
const EXTENSION: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/x-m4a': 'm4a', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' };

export async function POST(req: Request) {
  const ses = await sesionConPermisos(req);
  if (!ses) return noAutorizado();
  if (!tienePermiso(ses.permisos, 'informes.crear')) return sinPermiso();
  if (!hayDictado()) return NextResponse.json({ error: 'El dictado no está configurado: falta GROQ_API_KEY en el servidor.' }, { status: 503 });
  const audio = (await req.formData().catch(() => null))?.get('audio');
  if (!(audio instanceof Blob) || !audio.size) return NextResponse.json({ error: 'No llegó el audio.' }, { status: 400 });
  const ext = EXTENSION[audio.type.split(';')[0]];
  if (!ext) return NextResponse.json({ error: 'Este navegador graba en un formato que no se puede transcribir.' }, { status: 415 });
  if (audio.size > MAX_BYTES) return NextResponse.json({ error: 'El audio es muy largo: dicta en partes.' }, { status: 413 });
  try {
    return NextResponse.json({ texto: await transcribir(audio, `voz.${ext}`, VOCABULARIO) });
  } catch (e) {
    return NextResponse.json({ error: `No se pudo transcribir (${e instanceof Error ? e.message : 'error'}).` }, { status: 502 });
  }
}
