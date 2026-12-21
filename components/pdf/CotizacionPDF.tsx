/**
 * El PDF de la cotización, con el formato de todos los documentos (components/pdf/base):
 *   1. Hoja 1: membrete con el N°, el título, y la ficha con el cliente a la izquierda y los datos de
 *      la cotización a la derecha (o la portada, si la primera sección es una portada).
 *   2. INTRODUCCIÓN y las secciones de la presentación.
 *   3. VALORIZACIÓN, a continuación y entera en una hoja (si no cabe donde va, pasa completa
 *      a la siguiente): resumen por partida, inversión total, forma de pago e «Importante».
 *   4. DETALLE DE LA COTIZACIÓN (hoja nueva) según «Qué ve el cliente». Cada partida va entera
 *      (si no cabe, pasa completa a la hoja siguiente); el cuadro de totales va con lo último.
 *   5. Cierre, en UN bloque que no se corta: aclaraciones y garantías, «Cómo aceptar», datos
 *      para transferir y firmas. Si cabe, sigue a los totales; si no, pasa entero a la hoja
 *      siguiente. Con aclaraciones largas, la letra baja lo justo (hasta 6,6 pt) para que todo quepa en
 *      una hoja; si ni así, parte en hoja nueva y sigue en la siguiente.
 *   6. Registro fotográfico (si viene de un levantamiento con fotos).
 * Nunca imprime costos, márgenes ni el tipo de cada línea. Marca en diagonal: BORRADOR,
 * ANULADA o EJEMPLO.
 */

import React from 'react';
import { tituloRepiteIntro } from '@/lib/textoFormato';
import { Document, Page, StyleSheet, View } from '@react-pdf/renderer';
import type { Cliente, Vendedor } from '@/types';
import type { EmpresaInfo } from '@/types';
import type { CotizacionDoc, Linea, PartidaCot, Seccion } from '@/lib/cotizador/tipos';
import { datoEncabezadoVisible, TITULO_VALORIZACION, type DatoEncabezado, type HitoCobro } from '@/lib/cotizador/tipos';
import { planActivo, planEnPalabras } from '@/lib/cotizador/planCobro';
export { DATOS_ENCABEZADO, type DatoEncabezado } from '@/lib/cotizador/tipos';
import { calcular, cantidadLegible, filasDelCliente, formatMonto, type Resultado } from '@/lib/cotizador/calculo';
import {
  AMARILLO, Cabecera, CabezaTabla, CEBRA, Ficha, FilaTabla, Firmas, FONDO, Fotos, GRIS, LINEA, MARGEN_ANGOSTO as MARGEN, Membrete, NEGRITA, Pie as PieHoja, s as base,
  Tabla, Text, TINTA, Titulo, type Columna,
} from '@/components/pdf/base';
import TextoFormato, { altoTexto, TEXTO } from '@/components/pdf/TextoFormato';
import { formatDate } from '@/utils';

const WHITE = '#ffffff';
/** Márgenes de arriba y abajo: más ajustados que en los informes, para que el cierre quepa en una hoja. */
const ARRIBA = 66, ABAJO = 50;

const s = StyleSheet.create({
  page: { ...base.hoja, fontSize: 8.6, paddingTop: ARRIBA, paddingBottom: ABAJO, paddingHorizontal: MARGEN },
  rotulo: { fontSize: 7.6, fontFamily: NEGRITA, color: TINTA, marginBottom: 5 },
  card: { backgroundColor: CEBRA, padding: '9 12', borderLeftWidth: 3.75, marginBottom: 12 },
  fila: { flexDirection: 'row', marginBottom: 2 },
  k: { width: 70, fontSize: 7.5, color: GRIS },
  v: { flex: 1, fontSize: 8 },
  titulo: { fontSize: 13, fontFamily: NEGRITA, marginBottom: 8, lineHeight: 1.3 },
  seccionTitulo: { fontSize: 9.8, fontFamily: NEGRITA, marginTop: 10, marginBottom: 4 },
  bloqueTitulo: { fontSize: 11.5, marginBottom: 8, paddingBottom: 5 },
  inv: { flexDirection: 'row', marginTop: 5, marginBottom: 8 },
  invIzq: { flex: 1, backgroundColor: TINTA, padding: '9 16', justifyContent: 'center' },
  invLbl: { fontSize: 7.6, fontFamily: NEGRITA, marginBottom: 4 },
  invTotal: { fontSize: 20, fontFamily: NEGRITA, color: WHITE },
  invSub: { fontSize: 7.5, color: '#cfcfcf', marginTop: 3 },
  invDer: { width: 190, backgroundColor: FONDO, padding: '8 14', justifyContent: 'center' },
  invK: { fontSize: 7, color: GRIS },
  invV: { fontSize: 8.5, fontFamily: NEGRITA, marginBottom: 3 },
  importante: { borderWidth: 0.5, borderColor: LINEA, padding: '7 12', marginTop: 4 },
  partidaCab: { flexDirection: 'row', backgroundColor: FONDO, padding: '6 8', marginTop: 8, borderLeftWidth: 3.75 },
  totales: { ...base.tabla, alignSelf: 'flex-end', width: 250, marginTop: 12, marginBottom: 0 },
  marca: { position: 'absolute', top: 330, left: 40, right: 40, textAlign: 'center', fontSize: 92, fontFamily: NEGRITA, color: '#000', opacity: 0.06, transform: 'rotate(-35deg)' },
});

/** Alto útil de una hoja A4 (842 pt menos los márgenes de arriba y abajo), con un poco de holgura. */
const ALTO_UTIL = 842 - ARRIBA - ABAJO - 20, ANCHO_UTIL = 595 - 2 * MARGEN;

/** Un rótulo de columna en dos líneas parejas, cortando entre palabras («MATERIALES / E INSUMOS»). */
function enDosLineas(t: string): string {
  const w = t.split(/\s+/).filter(Boolean);
  if (w.length < 2 || t.length <= 14) return t;
  let mejor = 1, peor = Infinity;
  for (let i = 1; i < w.length; i++) {
    const largo = Math.max(w.slice(0, i).join(' ').length, w.slice(i).join(' ').length);
    if (largo < peor) { peor = largo; mejor = i; }
  }
  return `${w.slice(0, mejor).join(' ')}\n${w.slice(mejor).join(' ')}`;
}

/** Diseño del PDF (ajustes_cotizacion.pdf_diseno, fase 8). */
export interface DisenoPDF {
  color?: string; titulo?: string; pie?: string;
  /** Nombres de las dos columnas del detalle de una partida de instalación (vacío: los de siempre). */
  col_materiales?: string; col_mano_obra?: string;
  /** Qué datos salen en el encabezado («Preparado para» y la referencia junto al N°). Sin marcar: todos. */
  encabezado?: Partial<Record<DatoEncabezado, boolean>>;
  mostrar_forma_pago?: boolean; mostrar_importante?: boolean; mostrar_como_aceptar?: boolean; mostrar_banco?: boolean; mostrar_firmas?: boolean;
}

export interface CotizacionPDFProps {
  diseno?: DisenoPDF | null;
  /** Fase 7: cómo se cobra (hitos); se imprime como «Forma de pago». */
  planCobro?: HitoCobro[] | null;
  doc: CotizacionDoc;
  cliente: Cliente | null;
  empresa: EmpresaInfo;
  vendedor?: Vendedor | null;
  sucursal?: { nombre: string; direccion?: string | null; comuna?: string | null } | null;
  contacto?: { nombre: string; email?: string | null; telefono?: string | null } | null;
  importante?: string | null;
  correoAceptar?: string | null;
  enlace?: string | null;
  marca?: 'BORRADOR' | 'ANULADA' | 'EJEMPLO' | null;
  fotos?: { url: string; caption: string }[];
  aceptacion?: { nombre: string; rut?: string | null; fecha: string; firma?: string | null } | null;
  /** De dónde viene la cotización (p. ej. «Solicitud SOL-0012»): sale junto al N°. */
  referencia?: string | null;
}

export default function CotizacionPDF(p: CotizacionPDFProps) {
  const { doc, empresa, cliente } = p;
  const m = doc.moneda;
  const r: Resultado = calcular(doc.items, doc.partidas, m, doc.valor_uf);
  const fmt = (v: number | null | undefined, u = false) => formatMonto(v, m, u);
  const folio = `IV-${String(doc.folio || 0).padStart(4, '0')}`;
  const nombreArchivo = doc.revision > 0 ? `${folio} · Revisión ${doc.revision}` : folio;
  const emision = doc.fecha_emision || doc.created_at;

  const secciones = (doc.secciones || []).filter(x => x.tipo === 'portada' || (x.texto || '').trim() || (x.titulo || '').trim());
  const portada: Seccion | null = secciones[0]?.tipo === 'portada' ? secciones[0] : null;
  const textos = secciones.filter(x => x.tipo !== 'portada');
  const hayIntro = !!doc.descripcion_general?.trim();
  const algoAntes = !!portada || hayIntro || textos.length > 0;
  const tituloVal = (doc.titulo_valorizacion || '').trim() || TITULO_VALORIZACION;
  // Diseño del PDF (Ajustes → Diseño del PDF). Lo que no se elige queda como siempre.
  const dz = p.diseno || {};
  const acento = /^#[0-9a-f]{6}$/i.test(dz.color || '') ? dz.color! : AMARILLO;
  const tituloDoc = (dz.titulo || '').trim().toUpperCase() || 'COTIZACIÓN';
  const ver = (k: keyof DisenoPDF) => dz[k] !== false;
  const enc = (k: DatoEncabezado) => datoEncabezadoVisible(dz.encabezado, k);
  // Columnas del detalle de una partida de instalación: lo que se suministra y lo que se hace.
  const colMateriales = (dz.col_materiales || '').trim() || 'Materiales e insumos';
  const colManoObra = (dz.col_mano_obra || '').trim() || 'Mano de obra y servicios';

  const partidas = doc.partidas || [];
  const lineasDe = (pid: string) => doc.items.filter(l => l.partidaId === pid);
  const sueltas = doc.items.filter(l => !l.partidaId || !partidas.some(x => x.id === l.partidaId));
  const conDescuento = r.totales.descuento > 0;
  // La columna «DESC.» solo si alguna línea trae el suyo (el de la partida va bajo su nombre).
  const conDescLineas = (doc.items || []).some(l => (Number(l.descuento) || 0) > 0);
  /** Bajo el nombre de una partida con descuento: cuánto se descontó (el de sus líneas y el suyo). */
  const notaDescuento = (pt: PartidaCot) => {
    const pc = r.partidas.get(pt.id);
    if (!pc || !(pc.descuento > 0)) return '';
    const pct = Number(pt.descuento) || 0;
    return pc.descuento === pc.descuentoPartida && pct ? `Con ${String(pct).replace('.', ',')} % de descuento (${fmt(pc.descuento)})` : `Incluye un descuento de ${fmt(pc.descuento)}`;
  };
  const enPesos = m === 'UF' && r.totales.totalClp !== null;

  const Marca = () => (p.marca ? <Text style={s.marca} fixed>{p.marca}</Text> : null);
  const H1 = ({ children }: { children: string }) => <Titulo acento={acento} style={s.bloqueTitulo}>{children}</Titulo>;
  /** Lo que va en todas las hojas: el pie, la marca y, desde la segunda, de qué cotización es. */
  const EnCadaHoja = ({ desde }: { desde: 1 | 2 }) => <>
    <Marca />
    <Cabecera desde={desde} empresa={empresa} texto={[`Cotización ${nombreArchivo}`, doc.titulo].filter(Boolean).join('  ·  ')} margen={MARGEN} />
    <PieHoja empresa={empresa} texto={(dz.pie || '').trim()} margen={MARGEN} />
  </>;

  const Encabezado = () => {
    const v = p.vendedor;
    const lugar = p.sucursal ? [p.sucursal.nombre, [p.sucursal.direccion, p.sucursal.comuna].filter(Boolean).join(', ')].filter(Boolean).join(' · ') : cliente?.direccion;
    const si = (k: DatoEncabezado, x?: string | null) => (enc(k) ? x || '' : '');
    return <>
      <Membrete empresa={empresa} acento={acento} tipo={`${tituloDoc} ${folio}`}
        rotulo={['DOCUMENTO COMERCIAL', doc.revision > 0 && `REVISIÓN ${doc.revision}`, enc('referencia') && p.referencia?.toUpperCase()].filter(Boolean).join('  ·  ')} />
      {/* El título va corto, como nombre del proyecto; si solo repite el comienzo de la
          introducción (títulos de antes armados con ella), no se imprime dos veces. */}
      {!portada && doc.titulo && !tituloRepiteIntro(doc.titulo, doc.descripcion_general) ? <Text style={s.titulo}>{doc.titulo}</Text> : null}
      <Ficha
        datos={[
          ['Cliente', <Text key="c" style={{ fontFamily: NEGRITA, fontSize: 8.8 }}>{cliente?.empresa || cliente?.nombre_cliente || 'Cliente'}</Text>],
          ['Contacto', si('contacto', p.contacto?.nombre || (cliente?.empresa ? cliente.nombre_cliente : ''))],
          ['RUT', si('rut', cliente?.rut)],
          ['Teléfono', si('telefono', p.contacto?.telefono || cliente?.telefono)],
          ['Correo', si('correo', p.contacto?.email || cliente?.email)],
          [p.sucursal ? 'Lugar' : 'Dirección', si('direccion', lugar)],
        ]}
        derecha={[
          ['Emisión', formatDate(emision)],
          ['Válida hasta', doc.valida_hasta ? formatDate(doc.valida_hasta) : ''],
          ['Responsable', [v?.nombre, v?.cargo].filter(Boolean).join(' — ')],
          // El teléfono va una vez: el del responsable, o el de la empresa si no tiene uno.
          ['Consultas', [v?.telefono || empresa.telefono, v?.email || empresa.email].filter(Boolean).join(' · ')],
          ['Elaborado por', [empresa.nombre, empresa.rut && `RUT ${empresa.rut}`].filter(Boolean).join(' — ')],
          ['Giro y dirección', [empresa.giro, empresa.direccion].filter(Boolean).join(' · ')],
        ]} />
    </>;
  };

  const Presentacion = () => (
    <View>
      {hayIntro && <View wrap>
        <TextoFormato texto={doc.descripcion_general} antes={<H1>Introducción</H1>} />
      </View>}
      {textos.map(x => (
        <View key={x.clave} break={!!x.hoja_nueva}>
          {(x.texto || '').trim() ? <TextoFormato texto={x.texto} antes={x.titulo || x.subtitulo ? <>
            {x.titulo ? <Text style={s.seccionTitulo}>{x.titulo}</Text> : null}
            {x.subtitulo ? <Text style={[TEXTO, { color: GRIS, marginBottom: 4 }]}>{x.subtitulo}</Text> : null}
          </> : undefined} /> : <>
            {x.titulo ? <Text style={s.seccionTitulo}>{x.titulo}</Text> : null}
            {x.subtitulo ? <Text style={[TEXTO, { color: GRIS, marginBottom: 4 }]}>{x.subtitulo}</Text> : null}
          </>}
        </View>
      ))}
    </View>
  );

  // La valorización va entera en una hoja; solo si tiene demasiadas partidas se deja cortar.
  const valorizacionCabe = partidas.length + (sueltas.length ? 1 : 0) <= 18;
  const Valorizacion = () => (
    <View wrap={!valorizacionCabe}>
      {algoAntes && <H1>{tituloVal}</H1>}
      {partidas.length > 0 && (
        <Tabla compacta columnas={[{ titulo: 'N°', ancho: 26, alinea: 'center' }, { titulo: 'Partida' }, ...(doc.que_ve_cliente !== 'total' ? [{ titulo: 'Valor neto', ancho: 96, alinea: 'right' as const }] : [])]}
          filas={[...partidas.map(pt => [pt.nombre || 'Partida', fmt(r.partidas.get(pt.id)?.neto)]),
            ...(sueltas.length ? [['Ítems adicionales', fmt(sueltas.reduce((a, l) => a + (r.lineas.get(l.id)?.neto || 0), 0))]] : [])]
            .map(([nombre, valor], i) => [String(i + 1), nombre, ...(doc.que_ve_cliente !== 'total' ? [<Text key="v" style={{ fontFamily: NEGRITA, textAlign: 'right' }}>{valor}</Text>] : [])])} />
      )}
      <View style={s.inv} wrap={false}>
        <View style={s.invIzq}>
          <Text style={[s.invLbl, { color: acento }]}>INVERSIÓN TOTAL</Text>
          <Text style={s.invTotal}>{fmt(r.totales.total)}</Text>
          <Text style={s.invSub}>IVA incluido ({fmt(r.totales.iva)}){conDescuento ? ` · Ahorro incluido: ${fmt(r.totales.descuento)}` : ''}</Text>
          {enPesos ? <Text style={s.invSub}>Equivalente a {formatMonto(r.totales.totalClp, 'CLP')} (UF {doc.valor_uf?.toLocaleString('es-CL')}{doc.fecha_valor_uf ? ` al ${formatDate(doc.fecha_valor_uf)}` : ''})</Text> : null}
        </View>
        <View style={s.invDer}>
          <Text style={s.invK}>Válida hasta</Text><Text style={s.invV}>{doc.valida_hasta ? formatDate(doc.valida_hasta) : '—'}</Text>
          <Text style={s.invK}>Moneda</Text><Text style={s.invV}>{m === 'UF' ? 'Unidad de Fomento (UF)' : 'Peso chileno (CLP)'}</Text>
          <Text style={s.invK}>Neto</Text><Text style={[s.invV, { marginBottom: 0 }]}>{fmt(r.totales.neto)}</Text>
        </View>
      </View>
      {ver('mostrar_forma_pago') && planActivo(p.planCobro) ? (
        <View style={[s.importante, { marginBottom: 4 }]} wrap={false}>
          <Text style={s.rotulo}>FORMA DE PAGO</Text>
          <Text style={{ ...TEXTO, fontSize: 7.8 }}>{planEnPalabras(p.planCobro || [])[0].toUpperCase() + planEnPalabras(p.planCobro || []).slice(1)}.</Text>
        </View>
      ) : null}
      {ver('mostrar_importante') && <View style={s.importante} wrap={false}>
        <Text style={s.rotulo}>IMPORTANTE</Text>
        <TextoFormato estilo={{ ...TEXTO, fontSize: 7.6, color: GRIS }} texto={(p.importante || empresa.texto_importante || '').trim() ||
          `Todos los gastos o valores extraordinarios por factores externos a ${empresa.nombre} serán de responsabilidad de quien contrate los servicios; ${empresa.nombre} hará una cotización aparte por ellos.`} />
      </View>}
    </View>
  );

  const derecha = 'right' as const;
  const colDesc: Columna[] = conDescLineas ? [{ titulo: 'Desc.', ancho: 40, alinea: derecha }] : [];
  const colsVenta: Columna[] = [{ titulo: 'Cant.', ancho: 48 }, { titulo: 'Descripción' }, { titulo: 'Valor unit.', ancho: 74, alinea: derecha }, ...colDesc, { titulo: 'Total', ancho: 78, alinea: derecha }];
  const colsInstalacion: Columna[] = [{ titulo: 'Cant.', ancho: 48 }, { titulo: 'Descripción' }, { titulo: enDosLineas(colMateriales), ancho: 76, alinea: derecha },
    { titulo: enDosLineas(colManoObra), ancho: 76, alinea: derecha }, ...colDesc, { titulo: 'Total', ancho: 78, alinea: derecha }];
  const Fuerte = ({ children, centro }: { children: string; centro?: boolean }) => <Text style={{ fontFamily: NEGRITA, textAlign: centro ? 'left' : 'right' }}>{children}</Text>;

  /** Encabezado de columnas y filas de unas líneas (cada fila, un bloque que no se corta). */
  const filasDe = (lineas: Linea[], pt?: PartidaCot): { cols: React.ReactNode; filas: React.ReactNode[] } => {
    const instalacion = (pt?.tipo || 'instalacion') === 'instalacion';
    const columnas = instalacion ? colsInstalacion : colsVenta;
    const fila = (id: string, i: number, celdas: React.ReactNode[]) => <FilaTabla key={id} compacta columnas={columnas} celdas={celdas} fondo={i % 2 ? CEBRA : undefined} />;
    return {
      cols: <CabezaTabla compacta columnas={columnas} />,
      filas: instalacion
        ? filasDelCliente(lineas, r).map((f, i) => fila(f.principal.id, i, [
          `${cantidadLegible(f.cantidad)} ${f.unidad}`, f.descripcion,
          f.equipo === null ? '' : f.equipoUnitario !== null ? fmt(f.equipoUnitario, true) : '—',
          f.hh === null ? '' : f.hhUnitario !== null ? fmt(f.hhUnitario, true) : '—',
          ...(conDescLineas ? [f.descuentoPct ? `${f.descuentoPct} %` : f.descuento ? fmt(f.descuento) : ''] : []),
          <Fuerte key="t">{fmt(f.neto)}</Fuerte>,
        ]))
        : lineas.map((l, i) => {
          const x = r.lineas.get(l.id)!;
          return fila(l.id, i, [`${cantidadLegible(l.cantidad)} ${l.unidad}`, l.descripcion, fmt(x.precio, true), ...(conDescLineas ? [l.descuento ? `${l.descuento} %` : ''] : []), <Fuerte key="t">{fmt(x.neto)}</Fuerte>]);
        }),
    };
  };

  /**
   * El detalle como bloques hermanos que no se cortan: la cabecera de cada partida va con su
   * primera fila (no queda sola al pie de una hoja).
   */
  /** Alto aproximado (pt) de una fila del detalle: 8 pt, la descripción en su columna. */
  const altoFila = (desc: string, ancho: number) => 8.5 + Math.max(1, Math.ceil((desc || '').length / Math.floor(ancho / (8 * 0.48)))) * 10.4;
  const bloquesDetalle = (): { nodo: React.ReactNode; alto: number }[] => {
    const out: { nodo: React.ReactNode; alto: number }[] = [];
    if (doc.que_ve_cliente === 'detalle') {
      // Cada partida va ENTERA (no se corta entre hojas): si no cabe al final de una, pasa completa a
      // la siguiente. Solo una partida de más de ¾ de hoja se divide: la cabecera con sus dos primeras
      // filas y las dos últimas juntas, para que nunca quede una fila sola.
      const grupo = (clave: string, cab: React.ReactNode, altoCab: number, lineas: Linea[], pt: PartidaCot) => {
        const { cols, filas } = filasDe(lineas, pt);
        const instal = (pt.tipo || 'instalacion') === 'instalacion';
        const altos = (instal ? filasDelCliente(lineas, r).map(f => f.descripcion) : lineas.map(l => l.descripcion))
          .map(d => altoFila(d, (instal ? 227 : 305) - (conDescLineas ? 40 : 0)));
        const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
        const total = altoCab + 24 + suma(altos);
        if (total <= ALTO_UTIL * 0.75 || filas.length <= 4) {
          out.push({ nodo: <View key={clave} wrap={false}>{cab}{cols}{filas}</View>, alto: total });
          return;
        }
        out.push({ nodo: <View key={`${clave}-cab`} wrap={false}>{cab}{cols}{filas.slice(0, 2)}</View>, alto: altoCab + 24 + suma(altos.slice(0, 2)) });
        filas.slice(2, -2).forEach((f, j) => out.push({ nodo: f, alto: altos[j + 2] }));
        out.push({ nodo: <View key={`${clave}-fin`} wrap={false}>{filas.slice(-2)}</View>, alto: suma(altos.slice(-2)) });
      };
      partidas.forEach((pt, i) => grupo(pt.id, <>
        <View style={[s.partidaCab, { borderLeftColor: acento }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 8.8, fontFamily: NEGRITA }}>{i + 1}. {pt.nombre || 'Partida'}</Text>
            {(r.partidas.get(pt.id)?.descuento || 0) > 0 ? <Text style={{ fontSize: 7, color: GRIS, marginTop: 1 }}>{notaDescuento(pt)}</Text> : null}
          </View>
          <Text style={{ fontSize: 8.8, fontFamily: NEGRITA }}>{fmt(r.partidas.get(pt.id)?.neto)}</Text>
        </View>
        {pt.descripcion ? <View style={{ padding: '4 8' }}><TextoFormato estilo={{ ...TEXTO, fontSize: 7.8 }} texto={pt.descripcion} /></View> : null}
      </>, 30 + (pt.descripcion ? altoTexto(pt.descripcion, 7.8, 1.5, ANCHO_UTIL - 16) + 8 : 0), lineasDe(pt.id), pt));
      if (sueltas.length > 0) {
        grupo('sueltas', <View style={[s.partidaCab, { borderLeftColor: acento }]}><Text style={{ fontSize: 8.8, fontFamily: NEGRITA }}>Ítems adicionales</Text></View>,
          30, sueltas, { id: '', nombre: '', cantidad: 1, unidad: 'global', tipo: 'venta' });
      }
      return out;
    }
    const conValores = doc.que_ve_cliente === 'partidas';
    const columnas: Columna[] = [{ titulo: 'N°', ancho: 26, alinea: 'center' }, { titulo: 'Servicio o producto' },
      ...(conValores ? [{ titulo: 'Cantidad', ancho: 58, alinea: 'center' as const }, { titulo: 'Valor unit.', ancho: 80, alinea: derecha }, { titulo: 'Total', ancho: 84, alinea: derecha }] : [])];
    const cols = <CabezaTabla compacta columnas={columnas} />;
    const fila = (id: string, i: number, nombre: React.ReactNode, valores: React.ReactNode[]) =>
      <FilaTabla key={id} compacta columnas={columnas} celdas={[String(i + 1), nombre, ...(conValores ? valores : [])]} fondo={i % 2 ? CEBRA : undefined} />;
    const filas: React.ReactNode[] = [
      ...partidas.map((pt, i) => {
        const pc = r.partidas.get(pt.id);
        const exacto = pc?.valorUnitario !== null && pc?.valorUnitario !== undefined;
        return fila(pt.id, i, <View key="n">
          <Fuerte centro>{pt.nombre || 'Partida'}</Fuerte>
          {pt.descripcion ? <TextoFormato estilo={{ ...TEXTO, fontSize: 7.5, color: GRIS }} texto={pt.descripcion} /> : null}
          {conValores && (pc?.descuento || 0) > 0 ? <Text style={{ fontSize: 7, color: GRIS, marginTop: 1 }}>{notaDescuento(pt)}</Text> : null}
        </View>, [`${cantidadLegible(pt.cantidad)} ${pt.unidad}`, exacto ? fmt(pc!.valorUnitario, true) : '—', <Fuerte key="t">{fmt(pc?.neto)}</Fuerte>]);
      }),
      ...sueltas.map((l, i) => {
        const x = r.lineas.get(l.id)!;
        return fila(l.id, partidas.length + i, l.descripcion, [`${cantidadLegible(l.cantidad)} ${l.unidad}`, fmt(x.precio, true), <Fuerte key="t">{fmt(x.neto)}</Fuerte>]);
      }),
    ];
    out.push({ nodo: <View key="cols" wrap={false}>{cols}{filas[0]}</View>, alto: 46 }, ...filas.slice(1).map(nodo => ({ nodo, alto: 24 })));
    return out;
  };

  const Totales = () => {
    const columnas: Columna[] = [{ titulo: '' }, { titulo: '', ancho: 120, alinea: derecha }];
    const filas: [string, string][] = [
      ['Subtotal', fmt(r.totales.subtotal)],
      ...(conDescuento ? [['Descuento', `- ${fmt(r.totales.descuento)}`] as [string, string]] : []),
      ...(r.totales.exento > 0 ? [['Neto afecto', fmt(r.totales.afecto)], ['Exento (sin IVA)', fmt(r.totales.exento)]] as [string, string][] : [['Neto', fmt(r.totales.neto)] as [string, string]]),
      ['IVA 19 %', fmt(r.totales.iva)],
    ];
    const total = { fontFamily: NEGRITA, color: WHITE };
    return (
      <View style={s.totales} wrap={false}>
        {filas.map(([k, x]) => <FilaTabla key={k} compacta columnas={columnas} celdas={[k, <Fuerte key="t">{x}</Fuerte>]} />)}
        <FilaTabla columnas={columnas} fondo={TINTA} celdas={[<Text key="k" style={{ ...total, fontSize: 9.5 }}>TOTAL</Text>, <Text key="t" style={{ ...total, fontSize: 13, textAlign: 'right' }}>{fmt(r.totales.total)}</Text>]} />
        {enPesos && <FilaTabla compacta columnas={columnas} celdas={['En pesos (al valor UF)', formatMonto(r.totales.totalClp, 'CLP')]} />}
      </View>
    );
  };

  // El cuadro de totales va con lo último del detalle (la última partida entera, o las dos últimas
  // filas): nunca queda solo en una hoja.
  // Las columnas de materiales y mano de obra solo aparecen en el detalle de partidas de instalación.
  const conColumnas = doc.que_ve_cliente === 'detalle' && partidas.some(pt => (pt.tipo || 'instalacion') === 'instalacion' && lineasDe(pt.id).length > 0);
  const Detalle = () => {
    const bloques = bloquesDetalle();
    const n = bloques.length;
    const TOT = 130;
    let cola = n ? 1 : 0;
    if (n >= 2 && bloques[n - 1].alto < 60 && bloques[n - 1].alto + bloques[n - 2].alto + TOT <= ALTO_UTIL) cola = 2;
    if (n && bloques[n - 1].alto + TOT > ALTO_UTIL) cola = 0;
    return (
      <View>
        <H1>Detalle de la cotización</H1>
        {conColumnas && (
          <Text style={{ fontSize: 7.6, color: GRIS, lineHeight: 1.45, marginBottom: 4 }}>
            Valores por unidad. {colMateriales}: lo que se suministra (equipos, materiales y accesorios). {colManoObra}: la
            instalación y los servicios de cada ítem. El total de la fila incluye ambos.
          </Text>
        )}
        {bloques.slice(0, n - cola).map(b => b.nodo)}
        <View wrap={false}>{bloques.slice(n - cola).map(b => b.nodo)}<Totales /></View>
      </View>
    );
  };

  // El cierre (aclaraciones + cómo aceptar + transferencia + firmas) va en una sola hoja. Si las
  // aclaraciones son largas, con letra un poco menor; solo si ni así caben, se deja cortar.
  const conBanco = ver('mostrar_banco') && !!(empresa.banco || empresa.cuenta_bancaria);
  const altoTarjetas = conBanco ? 95 : ver('mostrar_como_aceptar') ? (p.enlace ? 70 : 58) : 0;
  const fijoCierre = 32 + 14 + altoTarjetas + (ver('mostrar_firmas') ? 100 : 0);
  // Letra de las aclaraciones: 8,8 pt (algo mayor que el resto). Si el cierre no cabe en una hoja,
  // baja de a 0,2 pt (y el interlineado con ella) lo justo para que quepa, sin pasar de 6,6 pt.
  const LETRA_ACLARACIONES = { fontSize: 8.8, lineHeight: 1.5 };
  const letraCierre = (() => {
    for (let i = 0; i <= 11; i++) {
      const fontSize = Math.round((8.8 - i * 0.2) * 10) / 10;
      const l = { fontSize, lineHeight: Math.round((1.32 + ((fontSize - 6.6) / 2.2) * 0.18) * 100) / 100 };
      if (fijoCierre + altoTexto(doc.aclaraciones, l.fontSize, l.lineHeight, ANCHO_UTIL) <= ALTO_UTIL) return l;
    }
    return null;
  })();
  // «Cómo aceptar», la transferencia y las firmas: siempre juntos y pegados al final de las
  // aclaraciones (sus dos últimos párrafos), para que nunca queden solos en una hoja.
  const Cierre = () => (
    <View>
      <View style={{ flexDirection: 'row' }}>
        {ver('mostrar_como_aceptar') && <View style={[s.card, { borderLeftColor: acento, flex: 1, marginRight: 12 }]}>
          <Text style={s.rotulo}>CÓMO ACEPTAR</Text>
          <Text style={[TEXTO, { fontSize: 7.8 }]}>
            {p.enlace ? 'Acepta en línea desde el enlace que te enviamos' : 'Responde aceptando esta cotización'}
            {(p.correoAceptar || empresa.email) ? ` o escribe a ${p.correoAceptar || empresa.email}` : ''}, indicando el N° {folio}.
          </Text>
          {p.enlace ? <Text style={[TEXTO, { fontSize: 7.2, color: GRIS, marginTop: 3 }]}>{p.enlace}</Text> : null}
        </View>}
        {ver('mostrar_banco') && (empresa.banco || empresa.cuenta_bancaria) ? (
          <View style={[s.card, { borderLeftColor: acento, flex: 1 }]}>
            <Text style={s.rotulo}>DATOS PARA TRANSFERENCIA</Text>
            <View style={s.fila}><Text style={s.k}>Titular</Text><Text style={s.v}>{empresa.nombre}</Text></View>
            {empresa.rut ? <View style={s.fila}><Text style={s.k}>RUT</Text><Text style={s.v}>{empresa.rut}</Text></View> : null}
            {empresa.banco ? <View style={s.fila}><Text style={s.k}>Banco</Text><Text style={s.v}>{empresa.banco}</Text></View> : null}
            {empresa.tipo_cuenta ? <View style={s.fila}><Text style={s.k}>Tipo</Text><Text style={s.v}>{empresa.tipo_cuenta}</Text></View> : null}
            {empresa.cuenta_bancaria ? <View style={s.fila}><Text style={s.k}>N° de cuenta</Text><Text style={s.v}>{empresa.cuenta_bancaria}</Text></View> : null}
            {empresa.email ? <View style={s.fila}><Text style={s.k}>Correo</Text><Text style={s.v}>{empresa.email}</Text></View> : null}
          </View>
        ) : null}
      </View>
      {ver('mostrar_firmas') && <Firmas separacion={12} de={[
        { nombre: p.aceptacion?.nombre || 'Acepta el cliente', firma: p.aceptacion?.firma,
          detalle: [p.aceptacion ? `${p.aceptacion.rut ? `RUT ${p.aceptacion.rut} · ` : ''}aceptó en línea el ${formatDate(p.aceptacion.fecha)}` : 'Nombre, RUT y fecha'] },
        { nombre: p.vendedor?.nombre || empresa.nombre, detalle: [p.vendedor?.nombre ? `${p.vendedor.cargo || 'Representante comercial'} — ${empresa.nombre}` : 'Representante comercial'] },
      ]} />}
    </View>
  );
  const HojaFinal = () => (
    <View wrap={!letraCierre}>
      {doc.aclaraciones?.trim() ? (
        <TextoFormato texto={doc.aclaraciones} estilo={{ ...TEXTO, ...(letraCierre || LETRA_ACLARACIONES) }}
          antes={<H1>Aclaraciones y garantías</H1>}
          despues={<View style={{ marginTop: 14 }}><Cierre /></View>} />
      ) : <View wrap={false}><Cierre /></View>}
    </View>
  );

  return (
    <Document title={`Cotización ${nombreArchivo}`} author={empresa.nombre}>
      <Page size="A4" style={s.page}>
        <EnCadaHoja desde={2} />
        <Encabezado />
        {portada ? (
          <View style={{ marginTop: 50, marginBottom: 40 }}>
            <View style={{ width: 60, height: 4, backgroundColor: acento, marginBottom: 16 }} />
            <Text style={{ fontSize: 26, fontFamily: NEGRITA, lineHeight: 1.25, marginBottom: 10 }}>{portada.titulo?.trim() || doc.titulo}</Text>
            {portada.subtitulo ? <Text style={{ fontSize: 13, color: GRIS }}>{portada.subtitulo}</Text> : null}
            {portada.texto?.trim() ? <View style={{ marginTop: 14 }}><TextoFormato texto={portada.texto} /></View> : null}
          </View>
        ) : <Presentacion />}
        {portada && (hayIntro || textos.length > 0) && <View break><Presentacion /></View>}
        {/* Todo lo de antes del detalle, junto: la valorización sigue a la introducción. Solo una
            portada sin más texto queda sola en su hoja. */}
        <View break={!!portada && !hayIntro && textos.length === 0} style={{ marginTop: algoAntes ? 10 : 0 }}><Valorizacion /></View>
        <View break><Detalle /></View>
        {/* Si el cierre no cabe en una hoja ni con letra menor, parte en hoja nueva y sigue en la otra. */}
        <View style={{ marginTop: letraCierre ? 18 : 0 }} break={!letraCierre}><HojaFinal /></View>
      </Page>
      {(p.fotos || []).length > 0 && (
        <Page size="A4" style={s.page}>
          <EnCadaHoja desde={1} />
          <H1>Registro fotográfico</H1>
          <Fotos fotos={(p.fotos || []).map(f => ({ src: f.url, caption: f.caption }))} />
        </Page>
      )}
    </Document>
  );
}

export const nombrePDF = (doc: Pick<CotizacionDoc, 'folio' | 'revision'>, cliente?: string | null) =>
  `Cotizacion_IV-${String(doc.folio).padStart(4, '0')}${doc.revision > 0 ? `-rev${doc.revision}` : ''}${cliente ? '_' + cliente.replace(/[^\w]+/g, '_').slice(0, 40) : ''}.pdf`;
