/* eslint-disable jsx-a11y/alt-text -- <Image> de @react-pdf no admite alt */
/**
 * El PDF de la cotización con el orden de TecApp, en el estilo de InnVolt:
 *   1. Hoja 1: logo, tarjeta con N°/revisión/fechas, quién la emite y para quién, y el título
 *      (o la portada, si la primera sección es una portada).
 *   2. INTRODUCCIÓN y las secciones de la presentación, cada una entera en una hoja.
 *   3. VALORIZACIÓN, a continuación y entera en una hoja (si no cabe donde va, pasa completa
 *      a la siguiente): resumen por partida, inversión total, forma de pago e «Importante».
 *   4. DETALLE DE LA COTIZACIÓN (hoja nueva) según «Qué ve el cliente». Cada partida va entera
 *      (si no cabe, pasa completa a la hoja siguiente; una más larga que una hoja repite su nombre y
 *      los títulos de las columnas en cada hoja); el cuadro de totales va con lo último.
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
import { Document, Page, View, StyleSheet, Image } from '@react-pdf/renderer';
import { Text } from '@/components/pdf/base';
import TextoFormato, { altoTexto } from '@/components/pdf/TextoFormato';
import type { Cliente, Vendedor } from '@/types';
import type { EmpresaInfo } from '@/types';
import type { CotizacionDoc, Linea, PartidaCot, Seccion } from '@/lib/cotizador/tipos';
import { datoEncabezadoVisible, TITULO_VALORIZACION, type DatoEncabezado, type HitoCobro } from '@/lib/cotizador/tipos';
import { planActivo, planEnPalabras } from '@/lib/cotizador/planCobro';
export { DATOS_ENCABEZADO, type DatoEncabezado } from '@/lib/cotizador/tipos';
import { calcular, cantidadLegible, filasDelCliente, formatMonto, type Resultado } from '@/lib/cotizador/calculo';
import { formatDate, nombreArchivo as archivoSeguro } from '@/utils';
import { logoDocumento } from '@/lib/logoMarca';

// Paleta del kit de marca InnVolt: tinta, amarillo, gris y crema.
const INK = '#1a1813', DARK = '#1a1813', SPARK = '#f6c21c', WHITE = '#ffffff', MUTED = '#5f5b50', FAINT = '#8a8578', LINE = '#e3dfd4', TINT = '#f6f4ee';

const s = StyleSheet.create({
  page: { backgroundColor: WHITE, color: INK, fontFamily: 'Helvetica', fontSize: 8.5, paddingTop: 26, paddingBottom: 46, paddingHorizontal: 32 },
  barra: { position: 'absolute', top: 0, left: 0, right: 0, height: 4, flexDirection: 'row' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  logo: { width: 235, objectFit: 'contain' },
  /* Quién cotiza y para quién: dos fichas iguales, lado a lado, con los datos en el mismo orden. */
  fichas: { flexDirection: 'row', marginBottom: 12 },
  ficha: { flex: 1, backgroundColor: TINT, borderRadius: 6, borderTopWidth: 3, padding: '8 12 6' },
  fichaNombre: { fontSize: 11, fontFamily: 'Helvetica-Bold', lineHeight: 1.2, marginBottom: 4 },
  fichaFila: { flexDirection: 'row', marginBottom: 1.6 },
  fichaK: { width: 58, fontSize: 8.2, lineHeight: 1.2, color: MUTED },
  fichaV: { flex: 1, fontSize: 8.2, lineHeight: 1.2 },
  folio: { backgroundColor: DARK, borderRadius: 6, padding: '10 16', minWidth: 160, alignItems: 'center' },
  folioLbl: { fontSize: 7, fontFamily: 'Helvetica-Bold', color: SPARK, letterSpacing: 2.5, marginBottom: 3 },
  folioNum: { fontSize: 20, fontFamily: 'Helvetica-Bold', color: WHITE },
  folioSub: { fontSize: 7.5, color: '#cfcfcf', marginTop: 2 },
  rotulo: { fontSize: 7, fontFamily: 'Helvetica-Bold', letterSpacing: 2, color: INK, marginBottom: 6 },
  card: { backgroundColor: TINT, borderRadius: 6, padding: '9 12', borderLeftWidth: 3, borderLeftColor: SPARK, marginBottom: 12 },
  fila: { flexDirection: 'row', marginBottom: 2 },
  k: { width: 78, fontSize: 7.5, color: FAINT },
  v: { flex: 1, fontSize: 8 },
  titulo: { fontSize: 13, fontFamily: 'Helvetica-Bold', marginBottom: 10, lineHeight: 1.3 },
  texto: { fontSize: 8.3, color: '#333', lineHeight: 1.55 },
  seccionTitulo: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', marginTop: 10, marginBottom: 4 },
  bloqueTitulo: { fontSize: 11, fontFamily: 'Helvetica-Bold', letterSpacing: 1.5, marginBottom: 10, paddingBottom: 5, borderBottomWidth: 2, borderBottomColor: SPARK },
  resRow: { flexDirection: 'row', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: LINE },
  resNum: { width: 18, fontSize: 8, color: MUTED },
  resNom: { flex: 1, fontSize: 8.5, paddingRight: 8 },
  resVal: { width: 96, textAlign: 'right', fontSize: 8.5, fontFamily: 'Helvetica-Bold' },
  inv: { flexDirection: 'row', borderRadius: 6, overflow: 'hidden', marginTop: 14, marginBottom: 12 },
  invIzq: { flex: 1, backgroundColor: DARK, padding: '12 16' },
  invLbl: { fontSize: 7, fontFamily: 'Helvetica-Bold', color: SPARK, letterSpacing: 2.5, marginBottom: 4 },
  invTotal: { fontSize: 20, fontFamily: 'Helvetica-Bold', color: WHITE },
  invSub: { fontSize: 7.5, color: '#cfcfcf', marginTop: 3 },
  invDer: { width: 200, backgroundColor: TINT, padding: '10 14', justifyContent: 'center' },
  invK: { fontSize: 6.5, color: FAINT, textTransform: 'uppercase', letterSpacing: 0.5 },
  invV: { fontSize: 8.5, fontFamily: 'Helvetica-Bold', marginBottom: 5 },
  importante: { borderWidth: 1, borderColor: LINE, borderRadius: 6, padding: '9 12', marginTop: 4 },
  thRow: { flexDirection: 'row', backgroundColor: DARK, padding: '5 8', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  th: { fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: WHITE, letterSpacing: 0.6 },
  tr: { flexDirection: 'row', padding: '5 8', borderBottomWidth: 1, borderBottomColor: LINE, alignItems: 'flex-start' },
  td: { fontSize: 8 },
  partidaCab: { flexDirection: 'row', backgroundColor: TINT, padding: '6 8', marginTop: 8, borderLeftWidth: 3, borderLeftColor: SPARK },
  totales: { alignSelf: 'flex-end', width: 250, marginTop: 12, borderWidth: 1, borderColor: LINE, borderRadius: 6, overflow: 'hidden' },
  totRow: { flexDirection: 'row', justifyContent: 'space-between', padding: '5 10', borderBottomWidth: 1, borderBottomColor: LINE },
  totFinal: { flexDirection: 'row', justifyContent: 'space-between', padding: '8 10', backgroundColor: DARK },
  firmas: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 22 },
  firmaCol: { width: 220, alignItems: 'center' },
  firmaImg: { height: 52, width: 170, objectFit: 'contain' },
  firmaLinea: { width: '100%', borderTopWidth: 1, borderTopColor: INK, marginBottom: 4 },
  pie: { position: 'absolute', bottom: 18, left: 32, right: 32, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: FAINT },
  marca: { position: 'absolute', top: 330, left: 40, right: 40, textAlign: 'center', fontSize: 92, fontFamily: 'Helvetica-Bold', color: '#000', opacity: 0.06, transform: 'rotate(-35deg)' },
  fotos: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  fotoBox: { width: '48.5%', marginBottom: 12 },
  foto: { width: '100%', height: 185, objectFit: 'cover', borderRadius: 4 },
});

/** Alto útil de una hoja A4 (842 pt menos los márgenes de arriba y abajo), con un poco de holgura. */
const ALTO_UTIL = 842 - 26 - 46 - 20;

/** Diseño del PDF (ajustes_cotizacion.pdf_diseno, fase 8). */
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
/** Sin guiones de corte: una palabra no se parte entre líneas. */
const sinCortar = (palabra: string) => [palabra];

export interface DisenoPDF {
  color?: string; titulo?: string; pie?: string;
  /** Nombres de las dos columnas del detalle de una partida de instalación (vacío: los de siempre). */
  col_materiales?: string; col_mano_obra?: string;
  /** Qué datos salen en el encabezado («Preparada para» y la referencia junto al N°). Sin marcar: todos. */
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
  // InnVolt: siempre el logo oficial del kit de marca (no el antiguo subido en «Mi empresa»).
  const logo = logoDocumento(empresa, { absoluto: true });

  const secciones = (doc.secciones || []).filter(x => x.tipo === 'portada' || (x.texto || '').trim() || (x.titulo || '').trim());
  const portada: Seccion | null = secciones[0]?.tipo === 'portada' ? secciones[0] : null;
  const textos = secciones.filter(x => x.tipo !== 'portada');
  const hayIntro = !!doc.descripcion_general?.trim();
  const algoAntes = !!portada || hayIntro || textos.length > 0;
  const tituloVal = (doc.titulo_valorizacion || '').trim() || TITULO_VALORIZACION;
  // Diseño del PDF (Ajustes → Diseño del PDF). Lo que no se elige queda como siempre.
  const dz = p.diseno || {};
  const acento = /^#[0-9a-f]{6}$/i.test(dz.color || '') ? dz.color! : SPARK;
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

  const Pie = () => (
    <View style={s.pie} fixed>
      <Text>{(dz.pie || '').trim() || `${empresa.nombre} · Cotización ${nombreArchivo}`}</Text>
      <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
    </View>
  );
  const Marca = () => (p.marca ? <Text style={s.marca} fixed hyphenationCallback={sinCortar}>{p.marca}</Text> : null);
  const Barra = () => (
    <View style={s.barra} fixed><View style={{ flex: 1, backgroundColor: INK }} /><View style={{ width: 80, backgroundColor: acento }} /></View>
  );

  const Encabezado = () => (
    <View style={s.header}>
      {logo ? <Image src={logo} style={s.logo} /> : <Text style={{ flex: 1, fontSize: 22, fontFamily: 'Helvetica-Bold', paddingRight: 24 }}>{empresa.nombre.toUpperCase()}</Text>}
      <View style={s.folio}>
        <Text style={[s.folioLbl, { color: acento }]}>{tituloDoc}</Text>
        <Text style={s.folioNum}>{folio}</Text>
        {enc('referencia') && p.referencia ? <Text style={s.folioSub}>{p.referencia}</Text> : null}
        {doc.revision > 0 ? <Text style={[s.folioSub, { color: acento }]}>Revisión {doc.revision}</Text> : null}
        <Text style={s.folioSub}>Emitida {formatDate(emision)}</Text>
        {doc.valida_hasta ? <Text style={[s.folioSub, { color: acento }]}>Válida hasta {formatDate(doc.valida_hasta)}</Text> : null}
      </View>
    </View>
  );

  const Ficha = ({ rotulo, nombre, color, filas, estilo }: {
    rotulo: string; nombre: string; color: string; filas: [string, string | null | undefined | false][]; estilo?: { marginRight: number };
  }) => (
    <View style={[s.ficha, { borderTopColor: color }, estilo || {}]}>
      <Text style={s.rotulo}>{rotulo}</Text>
      <Text style={s.fichaNombre}>{nombre}</Text>
      {filas.filter(f => f[1]).map(([k, v]) => (
        <View key={k} style={s.fichaFila}><Text style={s.fichaK}>{k}</Text><Text style={s.fichaV}>{v}</Text></View>
      ))}
    </View>
  );

  const DeYPara = () => {
    const v = p.vendedor;
    // El correo es el de la empresa; el del responsable, solo si también es de la empresa.
    const dominio = (e?: string | null) => e?.split('@')[1]?.toLowerCase();
    const correo = v?.email && (!empresa.email || dominio(v.email) === dominio(empresa.email)) ? v.email : empresa.email;
    const nombre = cliente?.empresa || cliente?.nombre_cliente || 'Cliente';
    const contacto = p.contacto?.nombre || cliente?.nombre_cliente;
    const lugar = p.sucursal ? [p.sucursal.nombre, [p.sucursal.direccion, p.sucursal.comuna].filter(Boolean).join(', ')].filter(Boolean).join(' · ') : null;
    return (
      <View style={s.fichas}>
        <Ficha rotulo="EMITIDA POR" nombre={empresa.nombre} color={INK} estilo={{ marginRight: 12 }} filas={[
          ['RUT', empresa.rut],
          ['Giro', empresa.giro],
          ['Responsable', v?.nombre && [v.nombre, v.cargo].filter(Boolean).join(' · ')],
          ['Teléfono', v?.telefono || empresa.telefono],
          ['Correo', correo],
          ['Web', empresa.website?.replace(/^https?:\/\//, '')],
          ['Dirección', empresa.direccion],
        ]} />
        <Ficha rotulo="PREPARADA PARA" nombre={nombre} color={acento} filas={[
          ['RUT', enc('rut') && cliente?.rut],
          // Si el contacto es el mismo cliente, no se repite su nombre.
          ['Contacto', enc('contacto') && contacto?.trim() !== nombre.trim() && contacto],
          ['Teléfono', enc('telefono') && (p.contacto?.telefono || cliente?.telefono)],
          ['Correo', enc('correo') && (p.contacto?.email || cliente?.email)],
          [lugar ? 'Lugar' : 'Dirección', enc('direccion') && (lugar || cliente?.direccion)],
        ]} />
      </View>
    );
  };

  // Cada texto va entero en una hoja. El primero comparte la hoja con el encabezado: si no cabe ahí,
  // empieza igual en ella y sigue en la otra (para no dejar una hoja con puro encabezado).
  const seCorta = (texto: string | null | undefined, primero: boolean) =>
    altoTexto(texto, s.texto.fontSize, s.texto.lineHeight, 531) + 40 > (primero && !portada ? 450 : ALTO_UTIL);
  const Presentacion = () => (
    <View>
      {hayIntro && <View wrap={seCorta(doc.descripcion_general, true)}>
        <TextoFormato estilo={s.texto} texto={doc.descripcion_general} antes={<Text style={[s.rotulo, { marginTop: 4 }]}>INTRODUCCIÓN</Text>} />
      </View>}
      {textos.map((x, i) => (
        <View key={x.clave} break={!!x.hoja_nueva} wrap={seCorta(x.texto, i === 0 && !hayIntro && !x.hoja_nueva)}>
          {(x.texto || '').trim() ? <TextoFormato estilo={s.texto} texto={x.texto} antes={x.titulo || x.subtitulo ? <>
            {x.titulo ? <Text style={s.seccionTitulo}>{x.titulo}</Text> : null}
            {x.subtitulo ? <Text style={[s.texto, { color: MUTED, marginBottom: 4 }]}>{x.subtitulo}</Text> : null}
          </> : undefined} /> : <>
            {x.titulo ? <Text style={s.seccionTitulo}>{x.titulo}</Text> : null}
            {x.subtitulo ? <Text style={[s.texto, { color: MUTED, marginBottom: 4 }]}>{x.subtitulo}</Text> : null}
          </>}
        </View>
      ))}
    </View>
  );

  // La valorización va entera en una hoja; solo si tiene demasiadas partidas se deja cortar.
  const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const importante = (p.importante || empresa.texto_importante || '').trim() ||
    `Todos los gastos o valores extraordinarios por factores externos a ${empresa.nombre} serán de responsabilidad de quien contrate los servicios; ${empresa.nombre} hará una cotización aparte por ellos.`;
  const valorizacionCabe = 48 + suma(partidas.map(pt => 8.5 + 10 * Math.ceil(((pt.nombre || '').length || 1) / 95))) + (sueltas.length ? 18.5 : 0)
    + 106 + (planActivo(p.planCobro) ? 52 : 0) + (ver('mostrar_importante') ? 34 + altoTexto(importante, 7.6, 1.55, 505) : 0) <= 842 - 26 - 46;
  const Valorizacion = () => (
    <View wrap={!valorizacionCabe}>
      {algoAntes && <Text style={[s.bloqueTitulo, { borderBottomColor: acento }]}>{tituloVal}</Text>}
      {(partidas.length > 0) && <>
        <Text style={s.rotulo}>RESUMEN POR PARTIDA</Text>
        {partidas.map((pt, i) => (
          <View key={pt.id} style={s.resRow} wrap={false}>
            <Text style={s.resNum}>{i + 1}</Text>
            <Text style={s.resNom}>{pt.nombre || 'Partida'}</Text>
            {doc.que_ve_cliente !== 'total' && <Text style={s.resVal}>{fmt(r.partidas.get(pt.id)?.neto)}</Text>}
          </View>
        ))}
        {sueltas.length > 0 && (
          <View style={s.resRow}><Text style={s.resNum}>{partidas.length + 1}</Text><Text style={s.resNom}>Ítems adicionales</Text>
            {doc.que_ve_cliente !== 'total' && <Text style={s.resVal}>{fmt(sueltas.reduce((a, l) => a + (r.lineas.get(l.id)?.neto || 0), 0))}</Text>}</View>
        )}
      </>}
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
          <Text style={{ ...s.texto, fontSize: 7.8 }}>{planEnPalabras(p.planCobro || [])[0].toUpperCase() + planEnPalabras(p.planCobro || []).slice(1)}.</Text>
        </View>
      ) : null}
      {ver('mostrar_importante') && <View style={s.importante} wrap={false}>
        <Text style={s.rotulo}>IMPORTANTE</Text>
        <TextoFormato estilo={{ ...s.texto, fontSize: 7.6, color: MUTED }} texto={importante} />
      </View>}
    </View>
  );

  const ColsVenta = ({ fixed }: { fixed?: boolean }) => (
    <View style={s.thRow} fixed={fixed || undefined}>
      <Text style={[s.th, { width: 40 }]}>CANT.</Text><Text style={[s.th, { flex: 1 }]}>DESCRIPCIÓN</Text>
      <Text style={[s.th, { width: 74, textAlign: 'right' }]}>VALOR UNIT.</Text>
      {conDescLineas && <Text style={[s.th, { width: 40, textAlign: 'right' }]}>DESC.</Text>}
      <Text style={[s.th, { width: 80, textAlign: 'right' }]}>TOTAL</Text>
    </View>
  );
  const ColsInstalacion = ({ fixed }: { fixed?: boolean }) => (
    <View style={s.thRow} fixed={fixed || undefined}>
      <Text style={[s.th, { width: 40 }]}>CANT.</Text><Text style={[s.th, { flex: 1 }]}>DESCRIPCIÓN</Text>
      <Text style={[s.th, { width: 76, textAlign: 'right' }]} hyphenationCallback={sinCortar}>{enDosLineas(colMateriales.toUpperCase())}</Text>
      <Text style={[s.th, { width: 76, textAlign: 'right' }]} hyphenationCallback={sinCortar}>{enDosLineas(colManoObra.toUpperCase())}</Text>
      {conDescLineas && <Text style={[s.th, { width: 40, textAlign: 'right' }]}>DESC.</Text>}
      <Text style={[s.th, { width: 80, textAlign: 'right' }]}>TOTAL</Text>
    </View>
  );

  /** Las filas de unas líneas (cada fila, un bloque que no se corta). */
  const esInstalacion = (pt: Pick<PartidaCot, 'tipo'>) => (pt.tipo || 'instalacion') === 'instalacion';
  const filasDe = (lineas: Linea[], pt: Pick<PartidaCot, 'tipo'>): React.ReactNode[] => {
    if (esInstalacion(pt)) {
      return filasDelCliente(lineas, r).map(f => (
          <View key={f.principal.id} style={s.tr} wrap={false}>
            <Text style={[s.td, { width: 40 }]}>{cantidadLegible(f.cantidad)} {f.unidad}</Text>
            <Text style={[s.td, { flex: 1, paddingRight: 6 }]}>{f.descripcion}</Text>
            <Text style={[s.td, { width: 76, textAlign: 'right' }]}>{f.equipo === null ? '' : f.equipoUnitario !== null ? fmt(f.equipoUnitario, true) : '—'}</Text>
            <Text style={[s.td, { width: 76, textAlign: 'right' }]}>{f.hh === null ? '' : f.hhUnitario !== null ? fmt(f.hhUnitario, true) : '—'}</Text>
            {conDescLineas && <Text style={[s.td, { width: 40, textAlign: 'right' }]}>{f.descuentoPct ? `${f.descuentoPct} %` : f.descuento ? fmt(f.descuento) : ''}</Text>}
            <Text style={[s.td, { width: 80, textAlign: 'right', fontFamily: 'Helvetica-Bold' }]}>{fmt(f.neto)}</Text>
          </View>
      ));
    }
    return lineas.map(l => {
        const c = r.lineas.get(l.id)!;
        return (
          <View key={l.id} style={s.tr} wrap={false}>
            <Text style={[s.td, { width: 40 }]}>{cantidadLegible(l.cantidad)} {l.unidad}</Text>
            <Text style={[s.td, { flex: 1, paddingRight: 6 }]}>{l.descripcion}</Text>
            <Text style={[s.td, { width: 74, textAlign: 'right' }]}>{fmt(c.precio, true)}</Text>
            {conDescLineas && <Text style={[s.td, { width: 40, textAlign: 'right' }]}>{l.descuento ? `${l.descuento} %` : ''}</Text>}
            <Text style={[s.td, { width: 80, textAlign: 'right', fontFamily: 'Helvetica-Bold' }]}>{fmt(c.neto)}</Text>
          </View>
        );
    });
  };

  /** Alto aproximado (pt) de una fila del detalle: 8 pt, la descripción en su columna. */
  const altoFila = (desc: string, ancho: number) => 11 + Math.max(1, Math.ceil((desc || '').length / Math.floor(ancho / (8 * 0.48)))) * 9.6;
  /** Alto del cuadro de totales y del título del detalle (con su nota). */
  const ALTO_TOTALES = 130, ALTO_TITULO = 62;

  /** Filas que siguen en otra hoja: las dos últimas van con los totales, para que nunca queden solos. */
  const conCierre = (filas: React.ReactNode[], altos: number[], ultima: boolean) => {
    const juntas = suma(altos.slice(-2)) + ALTO_TOTALES <= ALTO_UTIL * 0.8 ? 2 : 1;
    return <>
      {filas.slice(0, -juntas)}
      <View wrap={false}>{filas.slice(-juntas)}{ultima && <Totales />}</View>
    </>;
  };

  /**
   * Una partida del detalle. Va ENTERA (la última, con los totales): si no cabe donde va, pasa completa
   * a la hoja siguiente. Solo si no cabe en una hoja se divide: parte en hoja nueva y repite su nombre
   * y los títulos de las columnas en cada una.
   */
  const partidaDetalle = (clave: string, i: number, ultima: boolean, cab: React.ReactNode, descripcion: string | null | undefined, lineas: Linea[], tipo: PartidaCot['tipo']) => {
    const pt = { tipo };
    const instal = esInstalacion(pt);
    const Cols = instal ? ColsInstalacion : ColsVenta;
    const filas = filasDe(lineas, pt);
    const altos = (instal ? filasDelCliente(lineas, r).map(f => f.descripcion) : lineas.map(l => l.descripcion))
      .map(d => altoFila(d, (instal ? 235 : 315) - (conDescLineas ? 40 : 0)));
    const texto = descripcion ? <View style={{ padding: '4 8' }}><TextoFormato estilo={{ ...s.texto, fontSize: 7.8 }} texto={descripcion} /></View> : null;
    const alto = 54 + (descripcion ? altoTexto(descripcion, 7.8, 1.55, 515) + 8 : 0) + suma(altos);
    if (filas.length <= 2 || alto + (i === 0 ? ALTO_TITULO : 0) + (ultima ? ALTO_TOTALES : 0) <= ALTO_UTIL) {
      return <View key={clave} wrap={false}>{cab}{texto}<Cols />{filas}{ultima && <Totales />}</View>;
    }
    return <View key={clave} break={i > 0}><View fixed>{cab}</View>{texto}<Cols fixed />{conCierre(filas, altos, ultima)}</View>;
  };

  const partidasDetalle = () => {
    const n = partidas.length + (sueltas.length ? 1 : 0);
    return <>
      {partidas.map((pt, i) => partidaDetalle(pt.id, i, i === n - 1,
        <View style={[s.partidaCab, { borderLeftColor: acento }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 8.8, fontFamily: 'Helvetica-Bold' }}>{i + 1}. {pt.nombre || 'Partida'}</Text>
            {(r.partidas.get(pt.id)?.descuento || 0) > 0 ? <Text style={{ fontSize: 7, color: MUTED, marginTop: 1 }}>{notaDescuento(pt)}</Text> : null}
          </View>
          <Text style={{ fontSize: 8.8, fontFamily: 'Helvetica-Bold' }}>{fmt(r.partidas.get(pt.id)?.neto)}</Text>
        </View>, pt.descripcion, lineasDe(pt.id), pt.tipo))}
      {sueltas.length > 0 && partidaDetalle('sueltas', n - 1, true,
        <View style={[s.partidaCab, { borderLeftColor: acento }]}><Text style={{ fontSize: 8.8, fontFamily: 'Helvetica-Bold' }}>Ítems adicionales</Text></View>, null, sueltas, 'venta')}
      {n === 0 && <Totales />}
    </>;
  };

  /** Una fila por partida («Qué ve el cliente»: las partidas o solo el total). */
  const tablaPartidas = () => {
    const cols = (
          <View style={s.thRow} fixed>
            <Text style={[s.th, { width: 18 }]}>#</Text><Text style={[s.th, { flex: 1 }]}>SERVICIO O PRODUCTO</Text>
            {doc.que_ve_cliente === 'partidas' && <>
              <Text style={[s.th, { width: 56, textAlign: 'center' }]}>CANTIDAD</Text>
              <Text style={[s.th, { width: 80, textAlign: 'right' }]}>VALOR UNIT.</Text>
              <Text style={[s.th, { width: 84, textAlign: 'right' }]}>TOTAL</Text>
            </>}
          </View>
    );
    const filas: React.ReactNode[] = [
          ...partidas.map((pt, i) => {
            const pc = r.partidas.get(pt.id);
            const exacto = pc?.valorUnitario !== null && pc?.valorUnitario !== undefined;
            return (
              <View key={pt.id} style={s.tr} wrap={false}>
                <Text style={[s.td, { width: 18, color: MUTED }]}>{i + 1}</Text>
                <View style={{ flex: 1, paddingRight: 6 }}>
                  <Text style={[s.td, { fontFamily: 'Helvetica-Bold' }]}>{pt.nombre || 'Partida'}</Text>
                  {pt.descripcion ? <TextoFormato estilo={{ ...s.texto, fontSize: 7.5, color: MUTED }} texto={pt.descripcion} /> : null}
                  {doc.que_ve_cliente === 'partidas' && (pc?.descuento || 0) > 0 ? <Text style={{ fontSize: 7, color: MUTED, marginTop: 1 }}>{notaDescuento(pt)}</Text> : null}
                </View>
                {doc.que_ve_cliente === 'partidas' && <>
                  <Text style={[s.td, { width: 56, textAlign: 'center' }]}>{cantidadLegible(pt.cantidad)} {pt.unidad}</Text>
                  <Text style={[s.td, { width: 80, textAlign: 'right' }]}>{exacto ? fmt(pc!.valorUnitario, true) : '—'}</Text>
                  <Text style={[s.td, { width: 84, textAlign: 'right', fontFamily: 'Helvetica-Bold' }]}>{fmt(pc?.neto)}</Text>
                </>}
              </View>
            );
          }),
          ...sueltas.map((l, i) => {
            const c = r.lineas.get(l.id)!;
            return (
              <View key={l.id} style={s.tr} wrap={false}>
                <Text style={[s.td, { width: 18, color: MUTED }]}>{partidas.length + i + 1}</Text>
                <Text style={[s.td, { flex: 1 }]}>{l.descripcion}</Text>
                {doc.que_ve_cliente === 'partidas' && <>
                  <Text style={[s.td, { width: 56, textAlign: 'center' }]}>{cantidadLegible(l.cantidad)} {l.unidad}</Text>
                  <Text style={[s.td, { width: 80, textAlign: 'right' }]}>{fmt(c.precio, true)}</Text>
                  <Text style={[s.td, { width: 84, textAlign: 'right', fontFamily: 'Helvetica-Bold' }]}>{fmt(c.neto)}</Text>
                </>}
              </View>
            );
          }),
    ];
    const altos = [...partidas.map(pt => 24 + (pt.descripcion ? altoTexto(pt.descripcion, 7.5, 1.55, 270) : 0)), ...sueltas.map(() => 24)];
    return <View>{cols}{filas.length ? conCierre(filas, altos, true) : <Totales />}</View>;
  };

  const Totales = () => (
      <View style={s.totales} wrap={false}>
        <View style={s.totRow}><Text style={{ fontSize: 7.8, color: MUTED }}>Subtotal</Text><Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold' }}>{fmt(r.totales.subtotal)}</Text></View>
        {conDescuento && <View style={s.totRow}><Text style={{ fontSize: 7.8, color: MUTED }}>Descuento</Text><Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold' }}>− {fmt(r.totales.descuento)}</Text></View>}
        {r.totales.exento > 0 ? <>
          <View style={s.totRow}><Text style={{ fontSize: 7.8, color: MUTED }}>Neto afecto</Text><Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold' }}>{fmt(r.totales.afecto)}</Text></View>
          <View style={s.totRow}><Text style={{ fontSize: 7.8, color: MUTED }}>Exento (sin IVA)</Text><Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold' }}>{fmt(r.totales.exento)}</Text></View>
        </> : <View style={s.totRow}><Text style={{ fontSize: 7.8, color: MUTED }}>Neto</Text><Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold' }}>{fmt(r.totales.neto)}</Text></View>}
        <View style={s.totRow}><Text style={{ fontSize: 7.8, color: MUTED }}>IVA 19 %</Text><Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold' }}>{fmt(r.totales.iva)}</Text></View>
        <View style={s.totFinal}><Text style={{ fontSize: 9, fontFamily: 'Helvetica-Bold', color: WHITE, letterSpacing: 1 }}>TOTAL</Text><Text style={{ fontSize: 13, fontFamily: 'Helvetica-Bold', color: WHITE }}>{fmt(r.totales.total)}</Text></View>
        {enPesos && <View style={[s.totRow, { borderBottomWidth: 0 }]}><Text style={{ fontSize: 7.5, color: MUTED }}>En pesos (al valor UF)</Text><Text style={{ fontSize: 8 }}>{formatMonto(r.totales.totalClp, 'CLP')}</Text></View>}
      </View>
  );

  // Las columnas de materiales y mano de obra solo aparecen en el detalle de partidas de instalación.
  const conColumnas = doc.que_ve_cliente === 'detalle' && partidas.some(pt => (pt.tipo || 'instalacion') === 'instalacion' && lineasDe(pt.id).length > 0);
  const Detalle = () => (
    <View>
      <Text style={[s.bloqueTitulo, { borderBottomColor: acento }]}>DETALLE DE LA COTIZACIÓN</Text>
      {conColumnas && (
        <Text style={{ fontSize: 7.2, color: MUTED, lineHeight: 1.45, marginTop: -3, marginBottom: 9 }}>
          Valores por unidad. {colMateriales}: lo que se suministra (equipos, materiales y accesorios). {colManoObra}: la
          instalación y los servicios de cada ítem. El total de la fila incluye ambos.
        </Text>
      )}
      {doc.que_ve_cliente === 'detalle' ? partidasDetalle() : tablaPartidas()}
    </View>
  );

  // El cierre (aclaraciones + cómo aceptar + transferencia + firmas) va en una sola hoja. Si las
  // aclaraciones son largas, con letra un poco menor; solo si ni así caben, se deja cortar.
  const conBanco = ver('mostrar_banco') && !!(empresa.banco || empresa.cuenta_bancaria);
  const altoTarjetas = conBanco ? 95 : ver('mostrar_como_aceptar') ? (p.enlace ? 70 : 58) : 0;
  const fijoCierre = 32 + 14 + altoTarjetas + (ver('mostrar_firmas') ? 95 : 0);
  // Letra de las aclaraciones: 8,8 pt (algo mayor que el resto). Si el cierre no cabe en una hoja,
  // baja de a 0,2 pt (y el interlineado con ella) lo justo para que quepa, sin pasar de 6,6 pt.
  const LETRA_ACLARACIONES = { fontSize: 8.8, lineHeight: 1.5 };
  const letraCierre = (() => {
    for (let i = 0; i <= 11; i++) {
      const fontSize = Math.round((8.8 - i * 0.2) * 10) / 10;
      const l = { fontSize, lineHeight: Math.round((1.32 + ((fontSize - 6.6) / 2.2) * 0.18) * 100) / 100 };
      if (fijoCierre + altoTexto(doc.aclaraciones, l.fontSize, l.lineHeight, 531) <= ALTO_UTIL) return l;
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
          <Text style={[s.texto, { fontSize: 7.8 }]}>
            {p.enlace ? 'Acepta en línea desde el enlace que te enviamos' : 'Responde aceptando esta cotización'}
            {(p.correoAceptar || empresa.email) ? ` o escribe a ${p.correoAceptar || empresa.email}` : ''}, indicando el N° {folio}.
          </Text>
          {p.enlace ? <Text style={[s.texto, { fontSize: 7.2, color: MUTED, marginTop: 3 }]}>{p.enlace}</Text> : null}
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
      {ver('mostrar_firmas') && <View style={s.firmas} wrap={false}>
        <View style={s.firmaCol}>
          {p.aceptacion?.firma ? <Image src={p.aceptacion.firma} style={s.firmaImg} /> : <View style={{ height: 44 }} />}
          <View style={s.firmaLinea} />
          <Text style={{ fontSize: 8.5, fontFamily: 'Helvetica-Bold' }}>{p.aceptacion?.nombre || 'Acepta el cliente'}</Text>
          <Text style={{ fontSize: 7, color: MUTED }}>{p.aceptacion ? `${p.aceptacion.rut ? `RUT ${p.aceptacion.rut} · ` : ''}aceptó en línea el ${formatDate(p.aceptacion.fecha)}` : 'Nombre, RUT y fecha'}</Text>
        </View>
        <View style={s.firmaCol}>
          <View style={{ height: p.aceptacion?.firma ? 52 : 44 }} />
          <View style={s.firmaLinea} />
          <Text style={{ fontSize: 8.5, fontFamily: 'Helvetica-Bold' }}>{p.vendedor?.nombre || empresa.nombre}</Text>
          <Text style={{ fontSize: 7, color: MUTED }}>{p.vendedor?.nombre ? `${p.vendedor.cargo || 'Representante comercial'} · ${empresa.nombre}` : 'Representante comercial'}</Text>
        </View>
      </View>}
    </View>
  );
  const HojaFinal = () => (
    <View wrap={!letraCierre}>
      {doc.aclaraciones?.trim() ? (
        <TextoFormato texto={doc.aclaraciones} estilo={{ ...s.texto, ...(letraCierre || LETRA_ACLARACIONES) }}
          antes={<Text style={[s.bloqueTitulo, { borderBottomColor: acento }]}>ACLARACIONES Y GARANTÍAS</Text>}
          despues={<View style={{ marginTop: 14 }}><Cierre /></View>} />
      ) : <View wrap={false}><Cierre /></View>}
    </View>
  );

  return (
    <Document title={`Cotización ${nombreArchivo}`} author={empresa.nombre}>
      <Page size="A4" style={s.page}>
        <Barra /><Marca />
        <Encabezado />
        <DeYPara />
        {portada ? (
          <View style={{ marginTop: 50, marginBottom: 40 }}>
            <View style={{ width: 60, height: 4, backgroundColor: acento, marginBottom: 16 }} />
            <Text style={{ fontSize: 26, fontFamily: 'Helvetica-Bold', lineHeight: 1.25, marginBottom: 10 }}>{portada.titulo?.trim() || doc.titulo}</Text>
            {portada.subtitulo ? <Text style={{ fontSize: 13, color: MUTED }}>{portada.subtitulo}</Text> : null}
            {portada.texto?.trim() ? <View style={{ marginTop: 14 }}><TextoFormato estilo={s.texto} texto={portada.texto} /></View> : null}
          </View>
        ) : (
          <>
            {/* El título va corto, como nombre del proyecto; si solo repite el comienzo de la
                introducción (títulos de antes armados con ella), no se imprime dos veces. */}
            {doc.titulo && !tituloRepiteIntro(doc.titulo, doc.descripcion_general) ? <Text style={s.titulo}>{doc.titulo}</Text> : null}
            <Presentacion />
          </>
        )}
        {portada && (hayIntro || textos.length > 0) && <View break><Presentacion /></View>}
        {/* Todo lo de antes del detalle, junto: la valorización sigue a la introducción. Solo una
            portada sin más texto queda sola en su hoja. */}
        <View break={!!portada && !hayIntro && textos.length === 0} style={{ marginTop: algoAntes ? 10 : 0 }}><Valorizacion /></View>
        <View break><Detalle /></View>
        {/* Si el cierre no cabe en una hoja ni con letra menor, parte en hoja nueva y sigue en la otra. */}
        <View style={{ marginTop: letraCierre ? 18 : 0 }} break={!letraCierre}><HojaFinal /></View>
        <Pie />
      </Page>
      {(p.fotos || []).length > 0 && (
        <Page size="A4" style={s.page}>
          <Barra /><Marca />
          <Text style={[s.bloqueTitulo, { borderBottomColor: acento }]}>REGISTRO FOTOGRÁFICO</Text>
          <View style={s.fotos}>
            {(p.fotos || []).map((f, i) => (
              <View key={i} style={s.fotoBox} wrap={false}>
                <Image src={f.url} style={s.foto} />
                {f.caption ? <Text style={{ fontSize: 7.5, color: MUTED, marginTop: 3 }}>{f.caption}</Text> : null}
              </View>
            ))}
          </View>
          <Pie />
        </Page>
      )}
    </Document>
  );
}

export const nombrePDF = (doc: Pick<CotizacionDoc, 'folio' | 'revision'>, cliente?: string | null) =>
  `Cotizacion_IV-${String(doc.folio).padStart(4, '0')}${doc.revision > 0 ? `-rev${doc.revision}` : ''}${cliente ? '_' + archivoSeguro(cliente).slice(0, 40) : ''}.pdf`;
