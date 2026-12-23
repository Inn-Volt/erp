// /api/publico/visita/[token]: la propuesta de visita técnica de un envío, y el portal de quien la recibió.
// Sin sesión: el token del enlace es la llave, y ese enlace sirve para un solo cliente.
//   GET  lo que se ofreció, para leerlo y bajar el PDF, y en qué va su visita. Anota la primera vez que se
//        abre, salvo que la abra InnVolt (?interno=1).
//   POST {accion: 'registrar'} guarda sus datos: crea su ficha y su solicitud, y avisa (fase 40).
//        {accion: 'aceptar'} la acepta y la firma sobre esa misma solicitud (fase 39).

import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { empresaDe, esTokenValido, fechaChile, firmaValida, limpio, vendedorDe } from '@/lib/cotizacionPublica';
import { normalizarEstado } from '@/lib/cotizador/tipos';
import { pasosPortal, type PasoPortal } from '@/lib/portalVisita';
import {
  equivalenteVisita, faltaParaAceptar, faltaParaRegistrar, totalVisita, type DatosAceptacion, type DatosRegistro, type PropuestaVisita, type UfDelDia,
} from '@/lib/propuestaVisita';
import { formatearRut } from '@/lib/rut';
import type { PropuestaPublica } from '@/types/publico';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ token: string }> };
type Fila = Partial<Record<keyof DatosAceptacion, string | null>> & {
  id: string; estado: PropuestaPublica['estado']; propuesta: PropuestaVisita; importante: string | null; aclaraciones: string | null;
  valor_uf: number | null; fecha_valor_uf: string | null; valida_hasta: string | null; enviada_por: string | null;
  created_at: string; vista_at: string | null; aceptada_at: string | null; solicitud_id: string | null;
  /** No viene si falta correr el SQL de la fase 40. */
  registrada_at?: string | null;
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

/** Solo lo que cuelga de su solicitud: nunca lo demás que tenga ese cliente. */
async function seguimientoDe(f: Fila, vigente: boolean): Promise<PasoPortal[]> {
  const registrada = f.registrada_at || f.aceptada_at;
  if (!registrada) return [];
  const admin = getSupabaseAdmin();
  const [visitas, cotizaciones] = f.solicitud_id ? await Promise.all([
    admin.from('agendamientos').select('fecha, hora_inicio, estado').eq('solicitud_id', f.solicitud_id).neq('estado', 'Cancelada').order('fecha', { ascending: false }).limit(1),
    admin.from('cotizaciones').select('token_publico, estado, enviada_at').eq('solicitud_id', f.solicitud_id).not('enviada_at', 'is', null).order('enviada_at', { ascending: false }).limit(10),
  ]) : [{ data: null }, { data: null }];
  const cotizacion = (cotizaciones.data || []).map(c => ({ token_publico: c.token_publico as string, estado: normalizarEstado(c.estado, true) }))
    .find((c): c is { token_publico: string; estado: 'Enviada' | 'Aprobada' } => c.estado === 'Enviada' || c.estado === 'Aprobada');
  return pasosPortal({ registrada, aceptada: f.aceptada_at, porFirmar: vigente && f.estado === 'Enviada', visita: visitas.data?.[0] || null, cotizacion: cotizacion || null });
}

export async function GET(req: Request, ctx: Ctx) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return error('La consulta en línea no está habilitada todavía.', 503);
  try {
    const f = await cargar((await ctx.params).token);
    if (!f) return error(NO_EXISTE, 404);
    const admin = getSupabaseAdmin();
    if (!f.vista_at && new URL(req.url).searchParams.get('interno') !== '1') {
      await admin.from('propuestas_visita').update({ vista_at: new Date().toISOString() }).eq('id', f.id).is('vista_at', null);
    }
    const vigente = !f.valida_hasta || fechaChile(new Date()) <= f.valida_hasta;
    const [empresa, vendedor, ajustes, seguimiento] = await Promise.all([
      empresaDe(null), vendedorDe(f.enviada_por), admin.from('ajustes_cotizacion').select('pdf_diseno').eq('id', 1).maybeSingle(), seguimientoDe(f, vigente),
    ]);
    const { color, mostrar_banco } = (ajustes.data?.pdf_diseno || {}) as PropuestaPublica['diseno'];
    const publica: PropuestaPublica = {
      estado: f.estado, propuesta: { ...f.propuesta, mensaje: '' }, importante: f.importante, aclaraciones: f.aclaraciones, uf: ufDe(f),
      fecha: fechaChile(new Date(f.created_at)), vence: f.valida_hasta, vigente,
      registra: 'registrada_at' in f,
      registro: f.registrada_at || f.aceptada_at ? {
        nombre: f.nombre || '', empresa: f.empresa || '', rut: f.rut || '', telefono: f.telefono || '', correo: f.correo || '',
        direccion: f.direccion || '', necesita: f.necesita || '', horario: f.horario || '',
      } : null,
      aceptacion: f.estado === 'Aceptada' && f.aceptada_at ? { valor_id: f.valor_id || '', firma: f.firma || '', fecha: f.aceptada_at } : null,
      seguimiento,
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

/** Lo que escribió el cliente, recortado y con el RUT en orden. */
const datosDe = (b: Record<string, unknown>): DatosRegistro => {
  const rut = limpio(b.rut, 20);
  return {
    nombre: limpio(b.nombre, 120), empresa: limpio(b.empresa, 120), rut: rut && formatearRut(rut), telefono: limpio(b.telefono, 30), correo: limpio(b.correo, 120),
    direccion: limpio(b.direccion, 200), necesita: limpio(b.necesita, 1000), horario: limpio(b.horario, 200),
  };
};
/** Lo que no escribió va vacío de verdad (null), no como texto en blanco. */
const sinVacios = (d: object) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v || null]));

export async function POST(req: Request, ctx: Ctx) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return error('La firma en línea no está habilitada todavía.', 503);
  const b = ((await req.json().catch(() => null)) || {}) as Record<string, unknown>;
  const registrar = b.accion === 'registrar';
  try {
    const { token } = await ctx.params;
    const f = await cargar(token);
    if (!f) return error(NO_EXISTE, 404);
    const registro = datosDe(b);
    let resultado;
    if (registrar) {
      const falta = faltaParaRegistrar(registro);
      if (falta) return error(falta, 400);
      resultado = await getSupabaseAdmin().rpc('registrar_propuesta_visita', { p_token: token, p: sinVacios(registro) });
    } else {
      const datos: DatosAceptacion = { ...registro, valor_id: limpio(b.valor_id, 60), firma: firmaValida(b.firma) || '' };
      const falta = faltaParaAceptar(datos, f.propuesta.valores);
      if (falta) return error(falta, 400);
      const valor = f.propuesta.valores.find(v => v.id === datos.valor_id)!;
      const resumen = [`Aceptó y firmó en línea: ${valor.nombre}, ${totalVisita(valor, f.propuesta.moneda)}${valor.neto ? ' con IVA' : ''}`,
        equivalenteVisita(valor, f.propuesta.moneda, ufDe(f)), datos.rut && `RUT ${datos.rut}`].filter(Boolean).join('. ');
      resultado = await getSupabaseAdmin().rpc('aceptar_propuesta_visita', { p_token: token, p: { ...sinVacios(datos), resumen: `${resumen}.` } });
    }
    if (resultado.error) throw resultado.error;
    if (resultado.data !== 'ok') return error(...(RESPUESTAS[resultado.data as string] || RESPUESTAS.no_existe));
    return NextResponse.json({ ok: true });
  } catch { return error(`No se pudo registrar ${registrar ? 'tus datos' : 'tu firma'}. Intenta de nuevo.`, 500); }
}
