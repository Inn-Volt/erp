// /api/publico/visita/[token]: la propuesta de visita técnica de un envío (fase 39). Sin sesión: el
// token del enlace es la llave, y ese enlace sirve para una sola aceptación.
//   GET  lo que se ofreció, para leerlo y bajar el PDF. Anota la primera vez que se abre, salvo que la
//        abra InnVolt (?interno=1).
//   POST la acepta y la firma: crea la solicitud de la visita y avisa (aceptar_propuesta_visita).

import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { empresaDe, esTokenValido, fechaChile, firmaValida, limpio, vendedorDe } from '@/lib/cotizacionPublica';
import { equivalenteVisita, faltaParaAceptar, totalVisita, type DatosAceptacion, type PropuestaVisita, type UfDelDia } from '@/lib/propuestaVisita';
import { formatearRut } from '@/lib/rut';
import type { PropuestaPublica } from '@/types/publico';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ token: string }> };
type Fila = Partial<Record<keyof DatosAceptacion, string | null>> & {
  id: string; estado: PropuestaPublica['estado']; propuesta: PropuestaVisita; importante: string | null; aclaraciones: string | null;
  valor_uf: number | null; fecha_valor_uf: string | null; valida_hasta: string | null; enviada_por: string | null;
  created_at: string; vista_at: string | null; aceptada_at: string | null;
};
const error = (texto: string, status: number) => NextResponse.json({ error: texto }, { status });
const NO_EXISTE = 'No encontramos esta propuesta. Revisa el enlace o escríbenos.';

async function cargar(token: string): Promise<Fila | null> {
  if (!esTokenValido(token)) return null;
  const { data, error: e } = await getSupabaseAdmin().from('propuestas_visita').select('*').eq('token', token).maybeSingle();
  if (e) throw e;
  return data as Fila | null;
}
const ufDe = (f: Fila): UfDelDia | null => (f.valor_uf && f.fecha_valor_uf ? { valor: Number(f.valor_uf), fecha: f.fecha_valor_uf } : null);

export async function GET(req: Request, ctx: Ctx) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return error('La consulta en línea no está habilitada todavía.', 503);
  try {
    const f = await cargar((await ctx.params).token);
    if (!f) return error(NO_EXISTE, 404);
    const admin = getSupabaseAdmin();
    if (!f.vista_at && new URL(req.url).searchParams.get('interno') !== '1') {
      await admin.from('propuestas_visita').update({ vista_at: new Date().toISOString() }).eq('id', f.id).is('vista_at', null);
    }
    const [empresa, vendedor, ajustes] = await Promise.all([
      empresaDe(null), vendedorDe(f.enviada_por), admin.from('ajustes_cotizacion').select('pdf_diseno').eq('id', 1).maybeSingle(),
    ]);
    const { color, mostrar_banco } = (ajustes.data?.pdf_diseno || {}) as PropuestaPublica['diseno'];
    const publica: PropuestaPublica = {
      estado: f.estado, propuesta: { ...f.propuesta, mensaje: '' }, importante: f.importante, aclaraciones: f.aclaraciones, uf: ufDe(f),
      fecha: fechaChile(new Date(f.created_at)), vence: f.valida_hasta, vigente: !f.valida_hasta || fechaChile(new Date()) <= f.valida_hasta,
      aceptacion: f.estado === 'Aceptada' && f.aceptada_at ? {
        nombre: f.nombre || '', rut: f.rut || '', telefono: f.telefono || '', correo: f.correo || '', direccion: f.direccion || '',
        necesita: f.necesita || '', horario: f.horario || '', valor_id: f.valor_id || '', firma: f.firma || '', fecha: f.aceptada_at,
      } : null,
      empresa, vendedor, diseno: { color, mostrar_banco },
    };
    return NextResponse.json(publica, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return error('No se pudo cargar la propuesta. Intenta de nuevo.', 500); }
}

const RESPUESTAS: Record<string, [string, number]> = {
  no_existe: [NO_EXISTE, 404],
  respondida: ['Esta propuesta ya fue aceptada.', 409],
  anulada: ['Esta propuesta ya no está disponible. Escríbenos y te enviamos otra.', 410],
  vencida: ['Esta propuesta ya venció. Escríbenos y te enviamos otra.', 410],
};

export async function POST(req: Request, ctx: Ctx) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return error('La firma en línea no está habilitada todavía.', 503);
  const b = await req.json().catch(() => ({}));
  try {
    const { token } = await ctx.params;
    const f = await cargar(token);
    if (!f) return error(NO_EXISTE, 404);
    const rut = limpio(b?.rut, 20);
    const datos: DatosAceptacion = {
      nombre: limpio(b?.nombre, 120), rut: rut && formatearRut(rut), telefono: limpio(b?.telefono, 30), correo: limpio(b?.correo, 120),
      direccion: limpio(b?.direccion, 200), necesita: limpio(b?.necesita, 1000), horario: limpio(b?.horario, 200),
      valor_id: limpio(b?.valor_id, 60), firma: firmaValida(b?.firma) || '',
    };
    const falta = faltaParaAceptar(datos, f.propuesta.valores);
    if (falta) return error(falta, 400);
    const valor = f.propuesta.valores.find(v => v.id === datos.valor_id)!;
    const resumen = [`Aceptó y firmó en línea: ${valor.nombre}, ${totalVisita(valor, f.propuesta.moneda)}${valor.neto ? ' con IVA' : ''}`,
      equivalenteVisita(valor, f.propuesta.moneda, ufDe(f)), datos.rut && `RUT ${datos.rut}`].filter(Boolean).join('. ');
    const { data, error: e } = await getSupabaseAdmin().rpc('aceptar_propuesta_visita', {
      p_token: token, p: { ...datos, rut: datos.rut || null, correo: datos.correo || null, horario: datos.horario || null, resumen: `${resumen}.` },
    });
    if (e) throw e;
    if (data !== 'ok') return error(...(RESPUESTAS[data as string] || RESPUESTAS.no_existe));
    return NextResponse.json({ ok: true });
  } catch { return error('No se pudo registrar tu firma. Intenta de nuevo.', 500); }
}
