/* eslint-disable jsx-a11y/alt-text -- <Image> de @react-pdf no admite alt */
/**
 * Las piezas de todos los documentos de InnVolt (cotización, informes, acta, rendición, solicitud de
 * precios), con el formato de los informes técnicos (IT-0019): membrete con línea amarilla, cabecera
 * corrida, títulos en mayúsculas, fichas y tablas con líneas finas, recuadros y firmas.
 * Un documento nuevo se arma con estas piezas; así todos se ven de la misma empresa.
 */

import React from 'react';
import { Image, StyleSheet, Text as TextoPDF, View, type TextProps } from '@react-pdf/renderer';
import type { EmpresaInfo } from '@/types';
import { soloImprimible } from '@/lib/informeServicio';
import { logoDocumento } from '@/lib/logoMarca';

export const TINTA = '#111111', GRIS = '#6d6d6d', LINEA = '#d9d9d9', FONDO = '#f2f2f2', CEBRA = '#f7f7f7';
export const AMARILLO = '#ffc72c', AMBAR = '#b26a00', ROJO = '#b91c1c', VERDE = '#15803d';
export const NEGRITA = 'Helvetica-Bold', CURSIVA = 'Helvetica-Oblique';
/** Márgenes laterales (pt): el de los informes y el de los documentos con tablas de muchas columnas. */
export const MARGEN = 56.7, MARGEN_ANGOSTO = 40;

export const s = StyleSheet.create({
  hoja: { paddingTop: 75, paddingBottom: 64, fontFamily: 'Helvetica', fontSize: 9.6, color: TINTA },
  cabeza: { height: 35, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', borderBottomWidth: 0.5, borderBottomColor: LINEA, paddingBottom: 7 },
  pie: { position: 'absolute', bottom: 30, flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 0.5, borderTopColor: LINEA, paddingTop: 7, fontSize: 7, color: GRIS },
  h1: { fontFamily: NEGRITA, fontSize: 12.5, textTransform: 'uppercase', paddingBottom: 8, borderBottomWidth: 2.25, borderBottomColor: AMARILLO, marginBottom: 15 },
  h2: { fontFamily: NEGRITA, fontSize: 10.5, marginTop: 10, marginBottom: 7 },
  // (react-pdf calcula el interlineado con el tamaño del mismo estilo: van siempre juntos.)
  p: { fontSize: 9.6, lineHeight: 1.5, marginBottom: 7 },
  b: { fontFamily: NEGRITA },
  // El borde va en cada fila: si la tabla sigue en otra hoja, no queda un marco vacío.
  tabla: { borderTopWidth: 0.5, borderTopColor: LINEA, marginTop: 3, marginBottom: 7 },
  fila: { flexDirection: 'row', borderWidth: 0.5, borderTopWidth: 0, borderColor: LINEA, minHeight: 21 },
  celda: { paddingVertical: 5, paddingHorizontal: 6, justifyContent: 'center', borderLeftWidth: 0.5, borderLeftColor: LINEA, fontSize: 8.6, lineHeight: 1.3 },
  celdaCompacta: { paddingVertical: 4, paddingHorizontal: 5, fontSize: 8, lineHeight: 1.3 },
  fotos: { flexDirection: 'row', marginBottom: 12 },
  celdaFoto: { width: '50%', alignItems: 'center', paddingHorizontal: 6 },
  pieFoto: { fontFamily: CURSIVA, fontSize: 7.4, color: GRIS, textAlign: 'center', marginTop: 3, lineHeight: 1.3 },
  recuadro: { borderLeftWidth: 3.75, paddingVertical: 9, paddingHorizontal: 12, marginTop: 4, marginBottom: 12 },
  recuadroTitulo: { fontFamily: NEGRITA, fontSize: 8.2, marginBottom: 5 },
  cajas: { flexDirection: 'row', borderWidth: 0.5, borderColor: LINEA, marginBottom: 12 },
  caja: { flex: 1, paddingVertical: 8, paddingHorizontal: 9 },
  firmas: { flexDirection: 'row', borderWidth: 0.5, borderColor: LINEA, marginTop: 34 },
  firma: { flex: 1, alignItems: 'center', paddingHorizontal: 10, paddingBottom: 8 },
  firmaZona: { height: 46, width: '100%', alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: 0.75, borderBottomColor: TINTA, marginBottom: 6 },
  firmaGris: { fontSize: 7.8, color: GRIS, marginTop: 2, textAlign: 'center' },
});

/** react-pdf corta las palabras con las reglas del inglés: aquí van siempre enteras. */
const entera = (palabra: string | null) => [palabra || ''];
/** Un texto: sin guiones de corte y solo con lo que la letra del PDF sabe imprimir. */
export const Text = ({ children, ...p }: React.PropsWithChildren<TextProps>) => (
  <TextoPDF hyphenationCallback={entera} {...p}>{React.Children.map(children, x => (typeof x === 'string' ? soloImprimible(x) : x))}</TextoPDF>
);

/** Datos para llamar o escribir, sin «https://». */
const contactoDe = (e: EmpresaInfo) => [e.telefono, e.email, e.website?.replace(/^https?:\/\//, '')].filter(Boolean) as string[];

/** Encabezado de la primera hoja: qué es el documento y el logo, sobre la línea amarilla. */
export function Membrete({ empresa, rotulo, tipo, acento = AMARILLO, portada }: {
  empresa: EmpresaInfo; rotulo: string; tipo: string; acento?: string;
  /** En una portada va más holgado. */
  portada?: boolean;
}) {
  const logo = logoDocumento(empresa, { absoluto: true });
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', borderBottomWidth: 3, borderBottomColor: acento, ...(portada ? { paddingBottom: 17, marginBottom: 20, minHeight: 80 } : { marginTop: -33, paddingBottom: 12, marginBottom: 14, minHeight: 58 }) }}>
      <View style={{ flex: 1, paddingRight: 14 }}>
        <Text style={{ fontSize: 8, color: GRIS, marginBottom: 6 }}>{rotulo}</Text>
        {/* Un título largo baja la letra: no se corta ni pisa el logo. */}
        <Text style={{ fontFamily: NEGRITA, fontSize: Math.min(23, 330 / (tipo.length * 0.68)) }}>{tipo}</Text>
      </View>
      {logo ? <Image src={logo} style={{ width: 150, height: 52, objectFit: 'contain', objectPosition: 'right' }} /> : <Text style={{ fontFamily: NEGRITA, fontSize: 13 }}>{empresa.nombre}</Text>}
    </View>
  );
}

/** Cabecera de cada hoja: el logo chico y de qué documento es. `desde` 2: la primera hoja lleva el membrete. */
export function Cabecera({ empresa, texto, margen = MARGEN, desde = 1 }: { empresa: EmpresaInfo; texto: string; margen?: number; desde?: 1 | 2 }) {
  const logo = logoDocumento(empresa, { absoluto: true });
  const dentro = <View style={s.cabeza}>
    {logo ? <Image src={logo} style={{ width: 72, height: 25, objectFit: 'contain', objectPosition: 'left' }} /> : <Text style={s.b}>{empresa.nombre}</Text>}
    <Text style={{ fontSize: 7, color: GRIS, maxWidth: 380, textAlign: 'right' }}>{texto}</Text>
  </View>;
  const lugar = { position: 'absolute' as const, top: 24, left: margen, right: margen };
  return desde === 1 ? <View style={lugar} fixed>{dentro}</View>
    : <View style={lugar} fixed render={({ pageNumber }) => (pageNumber > 1 ? dentro : null)} />;
}

/** Pie de cada hoja: la empresa y el número de página. */
export function Pie({ empresa, texto, margen = MARGEN }: { empresa: EmpresaInfo; texto?: string; margen?: number }) {
  return (
    <View style={[s.pie, { left: margen, right: margen }]} fixed>
      <Text>{texto || [empresa.nombre, empresa.rut && `RUT ${empresa.rut}`, ...contactoDe(empresa)].filter(Boolean).join(' · ')}</Text>
      <TextoPDF render={({ pageNumber, totalPages }) => `Pág. ${pageNumber} de ${totalPages}`} />
    </View>
  );
}

/** Pie de una portada: el rubro y cómo ubicar a la empresa. */
export const PiePortada = ({ empresa, margen = MARGEN }: { empresa: EmpresaInfo; margen?: number }) => (
  <View style={{ position: 'absolute', bottom: 30, left: margen, right: margen, borderTopWidth: 0.5, borderTopColor: LINEA, paddingTop: 8, fontSize: 8, color: GRIS, lineHeight: 1.45 }}>
    <Text><TextoPDF style={{ fontFamily: NEGRITA, color: TINTA }}>{empresa.nombre}</TextoPDF>  ·  Ingeniería Eléctrica, Automatización y Corrientes Débiles  ·  Santiago, Chile</Text>
    <Text>{contactoDe(empresa).join('  ·  ')}</Text>
  </View>
);

/** Un título nunca queda solo al pie de una hoja: `minPresenceAhead` es lo que debe caber debajo. */
export const Titulo = ({ children, acento = AMARILLO, ...p }: React.PropsWithChildren<TextProps & { acento?: string }>) =>
  <Text minPresenceAhead={110} wrap={false} {...p} style={[s.h1, { borderBottomColor: acento }, ...[p.style || {}].flat()]}>{children}</Text>;
export const Subtitulo = ({ children, ...p }: React.PropsWithChildren<TextProps>) =>
  <Text minPresenceAhead={90} wrap={false} {...p} style={[s.h2, ...[p.style || {}].flat()]}>{children}</Text>;

/** Los párrafos de un texto simple. */
export const Parrafos = ({ texto }: { texto?: string | null }) => <>{(texto || '').split('\n').map(x => x.trim()).filter(Boolean).map((x, i) => <Text key={i} style={s.p}>{x}</Text>)}</>;

export type Dato = [nombre: string, valor: React.ReactNode];
const conValor = (d: Dato) => (typeof d[1] === 'string' ? !!d[1].trim() : !!d[1]);
/** Los datos del documento, uno por fila. Con `derecha`, dos columnas de datos (una hoja con poco espacio). */
export function Ficha({ datos, derecha }: { datos: Dato[]; derecha?: Dato[] }) {
  const izq = datos.filter(conValor), der = derecha?.filter(conValor);
  const celda = (d: Dato | undefined, clave: string, primera: boolean) => {
    const ancho = der ? 74 : 135, texto = der ? s.celdaCompacta : { paddingHorizontal: 7 };
    return [
      <View key={`${clave}n`} style={[s.celda, texto, { width: ancho }, primera ? { borderLeftWidth: 0 } : {}, { backgroundColor: FONDO }]}><Text style={{ fontFamily: NEGRITA, fontSize: der ? 7.6 : 9 }}>{d?.[0] || ''}</Text></View>,
      <View key={`${clave}v`} style={[s.celda, texto, { flex: 1 }]}>{typeof d?.[1] === 'string' || !d ? <Text style={{ fontSize: der ? 8.2 : 9.6 }}>{(d?.[1] as string) || ''}</Text> : d[1]}</View>,
    ];
  };
  return (
    <View style={[s.tabla, { marginBottom: 12 }]}>
      {Array.from({ length: Math.max(izq.length, der?.length || 0) }, (_, i) => (
        <View key={i} style={[s.fila, { minHeight: der ? 18 : 24.3 }]} wrap={false}>{celda(izq[i], 'i', true)}{der && celda(der[i], 'd', false)}</View>
      ))}
    </View>
  );
}

/** `ancho`: puntos; sin él, la columna toma lo que sobra. */
export interface Columna { titulo: string; ancho?: number; alinea?: 'left' | 'center' | 'right' }
interface OpcionesTabla { columnas: Columna[]; compacta?: boolean }
const cajaDe = (c: Columna, j: number, compacta?: boolean) => [s.celda, compacta ? s.celdaCompacta : {}, c.ancho ? { width: c.ancho } : { flex: 1 }, j === 0 ? { borderLeftWidth: 0 } : {}];
export const CabezaTabla = ({ columnas, compacta, fixed }: OpcionesTabla & { fixed?: boolean }) => (
  <View style={[s.fila, { backgroundColor: TINTA }, compacta ? { minHeight: 18 } : {}]} wrap={false} minPresenceAhead={40} {...(fixed ? { fixed } : {})}>
    {columnas.map((c, j) => <View key={j} style={cajaDe(c, j, compacta)}><Text style={{ fontFamily: NEGRITA, color: '#ffffff', textAlign: c.alinea || 'left', ...(compacta ? { fontSize: 7.4 } : {}) }}>{c.titulo}</Text></View>)}
  </View>
);
export const FilaTabla = ({ columnas, celdas, compacta, fondo, negrita }: OpcionesTabla & { celdas: React.ReactNode[]; fondo?: string; negrita?: boolean }) => (
  <View style={[s.fila, fondo ? { backgroundColor: fondo } : {}, compacta ? { minHeight: 18 } : {}]} wrap={false}>
    {celdas.map((x, j) => <View key={j} style={cajaDe(columnas[j], j, compacta)}>{typeof x === 'string' ? <Text style={{ textAlign: columnas[j].alinea || 'left', ...(negrita ? { fontFamily: NEGRITA } : {}) }}>{x}</Text> : x}</View>)}
  </View>
);
/** `total`: última fila destacada. `repetir`: los títulos salen de nuevo en cada hoja.
 *  El espacio de abajo es del contenedor: con margen en la tabla, react-pdf la manda entera a la
 *  hoja siguiente cuando lo único que no cabe es ese margen. */
export function Tabla({ filas, total, repetir, ...t }: OpcionesTabla & { filas: React.ReactNode[][]; total?: React.ReactNode[]; repetir?: boolean }) {
  return (
    <View style={{ paddingBottom: s.tabla.marginBottom }} wrap={filas.length > 2}>
      <View style={[s.tabla, { marginBottom: 0 }]}>
        <CabezaTabla {...t} fixed={repetir} />
        {filas.map((f, i) => <FilaTabla key={i} {...t} celdas={f} fondo={i % 2 ? CEBRA : undefined} />)}
        {total && <FilaTabla {...t} celdas={total} fondo={FONDO} negrita />}
      </View>
    </View>
  );
}

/** Las cifras del documento, una al lado de la otra. */
export const Cajas = ({ datos }: { datos: [string, string][] }) => (
  <View style={s.cajas} wrap={false}>
    {datos.map(([k, v], i) => <View key={k} style={[s.caja, i ? { borderLeftWidth: 0.5, borderLeftColor: LINEA } : {}]}><Text style={{ fontSize: 7.6, color: GRIS }}>{k}</Text><Text style={{ fontFamily: NEGRITA, fontSize: 11.5, marginTop: 3 }}>{v}</Text></View>)}
  </View>
);

/** Lo que no se puede pasar por alto. */
export const Recuadro = ({ titulo, children, tono = 'ambar' }: React.PropsWithChildren<{ titulo: string; tono?: 'ambar' | 'rojo' | 'gris' }>) => {
  const [color, fondo] = tono === 'rojo' ? [ROJO, '#fdf2f2'] : tono === 'gris' ? [AMARILLO, CEBRA] : [AMBAR, '#fff6db'];
  return <View style={[s.recuadro, { borderLeftColor: color, backgroundColor: fondo }]} wrap={false}><Text style={[s.recuadroTitulo, { color: tono === 'gris' ? TINTA : color }]}>{titulo}</Text>{children}</View>;
};

/** Una lista de verificación: qué se revisó y si quedó bien. */
export const Verificaciones = ({ lista }: { lista: { texto: string; ok: boolean }[] }) => (
  <Tabla columnas={[{ titulo: 'Verificación' }, { titulo: 'Estado', ancho: 65, alinea: 'center' }]}
    filas={lista.map((c, i) => [c.texto, <Text key={i} style={{ fontFamily: NEGRITA, textAlign: 'center', color: c.ok ? VERDE : ROJO }}>{c.ok ? 'Sí' : 'No'}</Text>])} />
);

export interface FotoPDF { src: string; caption: string }
/** Las fotos de a dos, completas (sin recortar). Una sola va más grande, al centro. */
export function Fotos({ fotos }: { fotos: FotoPDF[] }) {
  if (fotos.length === 1) {
    return <View style={{ alignItems: 'center', marginTop: 4, marginBottom: 12 }} wrap={false}><Image src={fotos[0].src} style={{ width: 260, height: 180, objectFit: 'contain' }} />{fotos[0].caption ? <Text style={s.pieFoto}>{fotos[0].caption}</Text> : null}</View>;
  }
  const filas = Array.from({ length: Math.ceil(fotos.length / 2) }, (_, i) => fotos.slice(i * 2, i * 2 + 2));
  return (
    <View style={{ marginTop: 4 }}>
      {filas.map((f, i) => (
        <View key={i} style={s.fotos} wrap={false}>
          {f.map((x, j) => <View key={j} style={s.celdaFoto}><Image src={x.src} style={{ width: 174, height: 131.5, objectFit: 'contain' }} />{x.caption ? <Text style={s.pieFoto}>{x.caption}</Text> : null}</View>)}
        </View>
      ))}
    </View>
  );
}

export interface Firmante { nombre?: string | null; detalle: (string | false | null | undefined)[]; firma?: string | null }
export const Firmas = ({ de, separacion = 34 }: { de: Firmante[]; separacion?: number }) => (
  <View style={[s.firmas, { marginTop: separacion }, de.length === 1 ? { width: '50%' } : {}]} wrap={false}>
    {de.map((f, i) => (
      <View key={i} style={[s.firma, i ? { borderLeftWidth: 0.5, borderLeftColor: LINEA } : {}]}>
        <View style={s.firmaZona}>{f.firma ? <Image src={f.firma} style={{ height: 42, width: 160, objectFit: 'contain' }} /> : null}</View>
        {f.nombre ? <Text style={s.b}>{f.nombre}</Text> : null}
        {f.detalle.filter(Boolean).map((x, j) => <Text key={j} style={s.firmaGris}>{x as string}</Text>)}
      </View>
    ))}
  </View>
);
