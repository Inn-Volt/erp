/**
 * Facturación por abono (fase 36): los documentos emitidos de cada trabajo (facturas, boletas y notas
 * de crédito). Se anotan al emitirlos en el portal del SII o se emiten con OpenFactura (el servidor
 * los anota). La lógica (cobrado vs facturado, montos, texto del documento) está en lib/facturacion.ts.
 */

import { supabase } from '@/lib/supabase';
import { leerTodo } from '@/lib/leerTodo';
import { fetchConSesion } from '@/lib/fetchConSesion';
import type { Desglose } from '@/lib/contabilidad';
import type { CodRef, DocVenta, TipoDoc } from '@/lib/facturacion';
import type { Partida } from '@/types';

export type OrigenDoc = 'sii' | 'openfactura' | 'anterior';
export interface DocumentoVenta extends DocVenta {
  cotizacion_id: string | null; cliente_id: string | null; glosa: string | null; cod_ref: CodRef | null;
  oc: string | null; hes: string | null; origen: OrigenDoc; pdf_path: string | null; created_at: string;
  clientes?: { nombre_cliente: string; rut: string | null } | null;
  cotizaciones?: { folio: number; titulo: string | null } | null;
}
export type DocumentoNuevo = Desglose & {
  cotizacion_id: string; tipo: TipoDoc; folio: string; fecha: string; glosa: string | null;
  referencia_id: string | null; cod_ref: CodRef | null; oc: string | null; hes: string | null; pdf_path: string | null;
};

/** El trabajo a facturar: la cotización (para el desglose y el texto) y el cliente con su ficha tributaria. */
export interface TrabajoFactura {
  id: string; folio: number; titulo: string | null; subtotal: number | null; iva: number | null; total: number | null; total_clp: number | null;
  partidas: (Partida & { tipo?: string })[] | null; cliente_id: string | null;
  clientes: {
    nombre_cliente: string; empresa: string | null; rut: string | null; giro: string | null; direccion: string | null; comuna: string | null;
    ciudad: string | null; tipo_persona: string | null; correo_dte: string | null; email: string | null; contacto_nombre: string | null;
  } | null;
}

/** Lo que se le pide al servidor para emitir con OpenFactura (ver app/api/dte/route.ts). */
export interface Emision {
  id: string; cotizacion_id: string; tipo: 33 | 34 | 61; monto: number; nombre: string; descripcion: string;
  oc?: string | null; hes?: string | null; referencia_id?: string | null; cod_ref?: CodRef | null; razon?: string | null;
}

const NUMEROS = ['neto', 'exento', 'iva', 'total', 'tipo'] as const;
const leer = (d: DocumentoVenta): DocumentoVenta => {
  const x = { ...d };
  for (const k of NUMEROS) (x as unknown as Record<string, number>)[k] = Number(d[k]);
  return x;
};
const lanzar = (e: unknown) => { if (e) throw e; };
const SEL = '*, clientes(nombre_cliente, rut), cotizaciones(folio, titulo)';

export const documentosService = {
  /** Los documentos (todos, o los de un rango de fechas), del más nuevo al más antiguo. */
  async listar(f: { desde?: string; hasta?: string } = {}): Promise<DocumentoVenta[]> {
    const { data, error } = await leerTodo<DocumentoVenta>((a, b) => {
      let q = supabase.from('documentos_venta').select(SEL);
      if (f.desde) q = q.gte('fecha', f.desde);
      if (f.hasta) q = q.lte('fecha', f.hasta);
      return q.order('fecha', { ascending: false }).order('created_at', { ascending: false }).order('id').range(a, b);
    });
    lanzar(error);
    return data.map(leer);
  },
  /** Solo lo que suma (para el Inicio): de qué trabajo, tipo, fecha y total. */
  async montos(): Promise<Pick<DocumentoVenta, 'cotizacion_id' | 'tipo' | 'fecha' | 'total'>[]> {
    const { data, error } = await supabase.from('documentos_venta').select('cotizacion_id, tipo, fecha, total').limit(5000);
    lanzar(error);
    return ((data || []) as Pick<DocumentoVenta, 'cotizacion_id' | 'tipo' | 'fecha' | 'total'>[]).map(d => ({ ...d, tipo: Number(d.tipo) as TipoDoc, total: Number(d.total) }));
  },
  async deTrabajo(cotId: string): Promise<DocumentoVenta[]> {
    const { data, error } = await supabase.from('documentos_venta').select(SEL).eq('cotizacion_id', cotId).order('fecha').order('created_at');
    lanzar(error);
    return ((data || []) as DocumentoVenta[]).map(leer);
  },
  async trabajo(cotId: string): Promise<TrabajoFactura | null> {
    const { data, error } = await supabase.from('cotizaciones')
      .select('id, folio, titulo, subtotal, iva, total, total_clp, partidas, cliente_id, clientes(nombre_cliente, empresa, rut, giro, direccion, comuna, ciudad, tipo_persona, correo_dte, email, contacto_nombre)')
      .eq('id', cotId).maybeSingle();
    lanzar(error);
    return data as unknown as TrabajoFactura | null;
  },

  /** Los RUT de la empresa, para reconocer que el PDF es propio (vacío si no se pueden ver). */
  async rutsEmpresa(): Promise<string[]> {
    const { data, error } = await supabase.from('empresas').select('rut');
    lanzar(error);
    return ((data || []) as { rut: string | null }[]).flatMap(e => (e.rut ? [e.rut] : []));
  },

  /** Anota un documento emitido en el portal del SII. */
  async anotar(d: DocumentoNuevo): Promise<string> {
    const { data, error } = await supabase.from('documentos_venta').insert({ ...d, origen: 'sii' }).select('id').single();
    lanzar(error);
    return (data as { id: string }).id;
  },
  /** Corrige el N°, la fecha o el PDF de lo anotado a mano. */
  async corregir(id: string, cambios: Partial<Pick<DocumentoVenta, 'folio' | 'fecha' | 'pdf_path'>>) {
    const { error } = await supabase.from('documentos_venta').update(cambios).eq('id', id);
    lanzar(error);
  },
  async borrar(d: Pick<DocumentoVenta, 'id' | 'pdf_path'>) {
    const { error } = await supabase.from('documentos_venta').delete().eq('id', d.id);
    lanzar(error);
    if (d.pdf_path?.startsWith('sii/')) await supabase.storage.from('dte').remove([d.pdf_path]);
  },
  async subirPdf(f: File): Promise<string> {
    const limpio = f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-60);
    const path = `sii/${new Date().getFullYear()}/${crypto.randomUUID()}-${limpio}`;
    const { error } = await supabase.storage.from('dte').upload(path, f, { contentType: f.type || 'application/pdf' });
    lanzar(error);
    return path;
  },
  async urlPdf(path: string): Promise<string | null> {
    const { data } = await supabase.storage.from('dte').createSignedUrl(path, 3600);
    return data?.signedUrl || null;
  },

  /** Emite con OpenFactura: el folio del SII y, si no se pudo anotar, el aviso. */
  async emitir(e: Emision): Promise<{ folio: string; aviso: string | null }> {
    const r = await fetchConSesion('/api/dte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accion: 'emitir_documento', ...e }) });
    const j = await r.json().catch(() => ({})) as { error?: string; folio?: string; aviso?: string | null };
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return { folio: String(j.folio ?? ''), aviso: j.aviso ?? null };
  },
};

/** ¿Falta correr supabase_fase36_facturacion.sql? */
export const faltaFase36 = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null;
  return !!x && (x.code === '42P01' || x.code === 'PGRST205' || /documentos_venta/.test(x.message || ''));
};
