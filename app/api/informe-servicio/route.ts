// GET  /api/informe-servicio → { redactar, dictar }: qué ayudas de IA hay configuradas.
// POST /api/informe-servicio → redacta un informe de servicio (fase 34) desde las notas de terreno:
//   { accion: 'puntos', tipo, servicios, motivo, puntos }  → { puntos }: un lote (hasta 3), en el mismo orden
//   { accion: 'cierre', tipo, servicios, motivo, … }       → { titulo, subtitulo, instalacion, resumen, conclusion, proximos_pasos }
// Nunca guarda nada: quien hace el informe lo revisa. Va por lotes porque cada consulta tiene ~10 s.
// Pide «Crear informes» (no «Usar la IA»): en terreno lo usan los técnicos.

import { NextResponse } from 'next/server';
import { sesionConPermisos, tienePermiso, noAutorizado, sinPermiso } from '@/lib/authServidor';
import { cadenaProveedores, generarJSON, hayDictado } from '@/lib/ia';
import { MAX_NOTA, nombreResultado, normalizarCierre, normalizarPuntos, PUNTOS_POR_LOTE, tipoInforme, type PuntoParaIA } from '@/lib/informeServicio';
import { ESQUEMA_CIERRE, ESQUEMA_PUNTOS, mensajeCierre, mensajePuntos, sistemaCierre, SISTEMA_PUNTOS } from '@/lib/informeServicioIA';
import { TIPO_SERVICIO_LABEL, type TipoServicio } from '@/types/solicitud';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const corto = (v: unknown, max: number) => String(v ?? '').slice(0, max).trim();
const listaDe = (v: unknown, n: number): unknown[] => (Array.isArray(v) ? v.slice(0, n) : []);

export async function GET(req: Request) {
  const ses = await sesionConPermisos(req);
  if (!ses) return noAutorizado();
  return NextResponse.json({ redactar: cadenaProveedores().length > 0, dictar: hayDictado() });
}

export async function POST(req: Request) {
  const ses = await sesionConPermisos(req);
  if (!ses) return noAutorizado();
  if (!tienePermiso(ses.permisos, 'informes.crear')) return sinPermiso();
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: 'Cuerpo de la solicitud inválido.' }, { status: 400 });

  const contexto = {
    tipo: tipoInforme(corto(b.tipo, 20)).clave,
    servicios: listaDe(b.servicios, 10).map(s => TIPO_SERVICIO_LABEL[s as TipoServicio]).filter(Boolean).join(', '),
    motivo: corto(b.motivo, 800),
  };
  try {
    if (b.accion === 'puntos') {
      const puntos: PuntoParaIA[] = (listaDe(b.puntos, PUNTOS_POR_LOTE) as Record<string, unknown>[]).map(p => ({
        titulo: corto(p?.titulo, 120), nota: corto(p?.nota, MAX_NOTA), prioridad: corto(p?.prioridad, 10), fotos: listaDe(p?.fotos, 12).map(f => corto(f, 160)).filter(Boolean),
      }));
      if (!puntos.some(p => p.nota)) return NextResponse.json({ error: 'No hay notas que redactar.' }, { status: 400 });
      const crudo = await generarJSON<unknown>({ system: SISTEMA_PUNTOS, user: mensajePuntos(contexto, puntos), schema: ESQUEMA_PUNTOS, rescatar: true, maxTokens: 2600 });
      return NextResponse.json({ puntos: normalizarPuntos(crudo, puntos.length) });
    }
    if (b.accion === 'cierre') {
      const puntos = listaDe(b.puntos, 40).map(p => corto(p, 600)).filter(Boolean);
      if (!puntos.length) return NextResponse.json({ error: 'El informe no tiene puntos.' }, { status: 400 });
      const crudo = await generarJSON<unknown>({
        system: sistemaCierre(tipoInforme(contexto.tipo).trabajo), schema: ESQUEMA_CIERRE, rescatar: true, maxTokens: 1600,
        user: mensajeCierre(contexto, { titulo: corto(b.titulo, 120), resultado: nombreResultado(corto(b.resultado, 20)), notas: corto(b.notas, 2000), materiales: corto(b.materiales, 800), puntos }),
      });
      return NextResponse.json(normalizarCierre(crudo));
    }
    return NextResponse.json({ error: 'Acción desconocida.' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'La IA no respondió.' }, { status: 502 });
  }
}
