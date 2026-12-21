/* eslint-disable jsx-a11y/alt-text -- <Image> de @react-pdf no admite alt */
/**
 * PDF de un informe hecho con plantilla: el informe técnico de la visita o el acta de entrega.
 * Fase 11 (estándar de informe técnico):
 *   · Ficha: cliente, ubicación, fecha y hora, técnico responsable, plantilla y versión.
 *   · Riesgos destacados al comienzo (respuestas marcadas como alerta).
 *   · Secciones numeradas; cada dato con su origen (medido, observado, declarado por el
 *     cliente, estimado). Listas como tablas (o como fichas si tienen muchas columnas).
 *   · Fotos numeradas con su descripción y de qué parte del informe son.
 *   · Sin bloques vacíos, sin preguntas internas, sin precios.
 *   · Nota de alcance: un levantamiento no es una certificación ni un ensayo normativo.
 */

import React from 'react';
import { Document, Image, Page, View } from '@react-pdf/renderer';
import type { EmpresaInfo } from '@/types';
import {
  alertasDe, seccionesDe, tipoDe, valorLegible, vacio,
  type CampoInforme, type FilaLista, type FotoInforme, type InformeLleno,
} from '@/services/informes';
import {
  Cabecera, Ficha, Firmas, FONDO, Fotos, GRIS, MARGEN, Membrete, NEGRITA, Parrafos, Pie, Recuadro, ROJO, s, Subtitulo, Tabla, Text, Titulo, Verificaciones,
  type Dato, type FotoPDF,
} from '@/components/pdf/base';
import TextoFormato from '@/components/pdf/TextoFormato';
import { fechaLarga } from '@/lib/informeServicioDoc';
import { formatDate } from '@/utils';

const NATURALEZA: Record<string, string> = { medido: 'Medido', observado: 'Observado', declarado: 'Declarado por el cliente', estimado: 'Estimado / inferido' };
// Lo que ya está en la ficha no se repite.
const EN_FICHA = new Set(['cliente', 'direccion', 'fecha', 'tecnico']);
const origen = { fontSize: 7.2, color: GRIS, marginTop: 1 };
const enRojo = { fontFamily: NEGRITA, color: ROJO };

export interface InformeGeneralPDFProps {
  empresa: EmpresaInfo;
  tipo: 'visita' | 'entrega';
  folio: string;
  fecha: string;
  hora?: string | null;
  cliente: { nombre: string; rut?: string | null; direccion?: string | null };
  referencia?: string | null;      // «IV-0012 · Tablero nuevo» o el título de la visita
  responsable?: string | null;
  informe: InformeLleno;
  trabajos?: string | null;
  observaciones?: string | null;
  fotos: { url: string; caption: string }[];
  recibidoPor?: string | null;
  recibidoRut?: string | null;
  firmaUrl?: string | null;
  firmadoAt?: string | null;
  /** Links de las fotos, archivos y firmas que van dentro de las preguntas. */
  urls?: Record<string, string>;
  estadoInforme?: string | null;
  completadoAt?: string | null;
}

export default function InformeGeneralPDF(p: InformeGeneralPDFProps) {
  const visita = p.tipo === 'visita';
  const titulo = visita ? 'INFORME DE VISITA' : 'ACTA DE ENTREGA';
  const urls = p.urls || {};
  const inf = p.informe;
  const folio = `${p.folio}${visita && p.estadoInforme === 'borrador' ? ' · BORRADOR' : ''}`;

  // Fotos numeradas en el orden en que aparecen en el informe.
  const fotos: FotoPDF[] = [];
  const sumarFoto = (src: string, caption: string) => fotos.push({ src, caption: `Foto ${fotos.length + 1}${caption ? `. ${caption}` : ''}` });
  const numerar = (lista: FotoInforme[] | undefined, de: string): number[] =>
    (lista || []).flatMap(f => (urls[f.path] ? [sumarFoto(urls[f.path], [f.caption, de].filter(Boolean).join(' · '))] : []));

  let seccion = 0;
  const h1 = (nombre: string, debajo?: number) => <Titulo style={seccion ? { marginTop: 16 } : {}} {...(debajo ? { minPresenceAhead: debajo } : {})}>{`${++seccion}.  ${nombre}`}</Titulo>;

  const visible = (c: CampoInforme) => !c.interno && !(c.precarga && EN_FICHA.has(c.precarga)) && !vacio(inf.respuestas?.[c.clave]);
  const secciones = seccionesDe(inf).map(sec => ({ ...sec, campos: sec.campos.filter(visible) })).filter(sec => sec.campos.length);
  const alertas = alertasDe(inf);

  const valorCampo = (c: CampoInforme, de: string) => {
    const v = inf.respuestas[c.clave];
    const t = tipoDe(c);
    if (t === 'foto') {
      const ns = numerar(v as FotoInforme[], c.etiqueta || de);
      return ns.length ? `Ver foto${ns.length > 1 ? 's' : ''} ${ns.join(', ')}` : valorLegible(c, v);
    }
    if (t === 'archivo') return ((v as FotoInforme[]) || []).map(a => a.nombre || a.path.split('/').pop()).join(', ');
    return valorLegible(c, v);
  };

  const lista = (c: CampoInforme) => {
    const sub = c.subcampos || [];
    const filas = (inf.respuestas[c.clave] as FilaLista[]) || [];
    // Solo las columnas que tienen algo en alguna fila.
    const cols = sub.filter(x => tipoDe(x) !== 'foto' && filas.some(f => !vacio(f[x.clave])));
    const colFoto = sub.find(x => tipoDe(x) === 'foto' && filas.some(f => (f[x.clave] as FotoInforme[] | undefined)?.some(ft => urls[ft.path])));
    const fotosFila = filas.map((f, i) => {
      if (!colFoto) return [];
      const nombre = cols[0] && typeof f[cols[0].clave] === 'string' ? ` (${f[cols[0].clave]})` : '';
      return numerar(f[colFoto.clave] as FotoInforme[], `${c.etiqueta} ${i + 1}${nombre}`);
    });
    const celda = (x: CampoInforme, f: FilaLista) => (vacio(f[x.clave]) ? '' : valorLegible(x, f[x.clave]));
    const enAlerta = (x: CampoInforme, f: FilaLista) => { const v = f[x.clave]; return typeof v === 'string' && (!!x.alerta?.includes(v) || !!c.alerta?.includes(v)); };
    return (
      <React.Fragment key={c.clave}>
        <Subtitulo style={c.naturaleza ? { marginBottom: 1 } : {}}>{c.etiqueta}{filas.length > 1 ? ` (${filas.length})` : ''}</Subtitulo>
        {c.naturaleza ? <Text style={[origen, { marginBottom: 5 }]}>{NATURALEZA[c.naturaleza]}</Text> : null}
        {/* Muchas columnas: una ficha por fila (una tabla de 10 columnas no se lee en A4). */}
        {cols.length > 6 ? filas.map((f, i) => {
          const datos = [...cols.filter(x => celda(x, f)).map((x): Dato => [x.etiqueta, celda(x, f)]), ...(fotosFila[i].length ? [['Fotos', fotosFila[i].join(', ')] as Dato] : [])];
          const mitad = Math.ceil(datos.length / 2);
          return <View key={i} wrap={false}><Text style={[s.b, { marginTop: 3 }]}>{c.etiqueta} {i + 1}</Text><Ficha datos={datos.slice(0, mitad)} derecha={datos.slice(mitad)} /></View>;
        }) : (
          <Tabla compacta repetir
            columnas={[{ titulo: 'N°', ancho: 24, alinea: 'center' }, ...cols.map(x => ({ titulo: x.etiqueta })), ...(colFoto ? [{ titulo: 'Fotos', ancho: 44 }] : [])]}
            filas={filas.map((f, i) => [String(i + 1), ...cols.map(x => (enAlerta(x, f) ? <Text key={x.clave} style={enRojo}>{celda(x, f)}</Text> : celda(x, f))), ...(colFoto ? [fotosFila[i].join(', ')] : [])])} />
        )}
      </React.Fragment>
    );
  };

  /** Una pregunta y su respuesta. Un párrafo largo va a todo el ancho y puede seguir en la otra hoja. */
  const campo = (c: CampoInforme, de: string) => {
    const nombre = <><Text style={{ fontFamily: NEGRITA, fontSize: 8.6 }}>{c.etiqueta}</Text>{c.naturaleza ? <Text style={origen}>{NATURALEZA[c.naturaleza]}</Text> : null}</>;
    if (tipoDe(c) === 'parrafo') return <View key={c.clave} style={{ marginTop: 9, marginBottom: 4 }}><View minPresenceAhead={30} style={{ marginBottom: 3 }}>{nombre}</View><Parrafos texto={valorCampo(c, de)} /></View>;
    const firma = tipoDe(c) === 'firma' ? urls[inf.respuestas[c.clave] as string] : null;
    return (
      <View key={c.clave} style={[s.fila, { borderTopWidth: 0.5, marginTop: -0.5 }]} wrap={false}>
        <View style={[s.celda, { width: 170, borderLeftWidth: 0, backgroundColor: FONDO }]}>{nombre}</View>
        <View style={[s.celda, { flex: 1 }]}>
          {firma ? <Image src={firma} style={{ height: 40, width: 140, objectFit: 'contain' }} />
            : <Text style={{ fontSize: 9, ...(alertas.some(a => a.etiqueta === c.etiqueta) ? enRojo : {}) }}>{tipoDe(c) === 'firma' ? 'Firmado' : valorCampo(c, de)}</Text>}
        </View>
      </View>
    );
  };

  const hayAntecedentes = !!inf.objetivo?.trim() || !!inf.intro?.trim() || alertas.length > 0;
  // Se arma en orden: así la numeración de las secciones y de las fotos sale corrida.
  const antecedentes = hayAntecedentes && <>
    {h1('Antecedentes y objetivo')}
    <Parrafos texto={inf.objetivo} />
    {inf.intro?.trim() ? <View style={{ marginBottom: 8 }}><TextoFormato texto={inf.intro} estilo={{ fontSize: 9.6, lineHeight: 1.5, color: '#111111' }} /></View> : null}
    {alertas.length > 0 && <Recuadro tono="rojo" titulo="RIESGOS Y OBSERVACIONES DESTACADAS">
      {alertas.map((a, i) => <Text key={i} style={{ fontSize: 9.2, lineHeight: 1.45 }}>•  <Text style={s.b}>{a.etiqueta}:</Text> {a.detalle || a.valor}</Text>)}
    </Recuadro>}
  </>;
  const cuerpo = secciones.map(sec => (
    <React.Fragment key={sec.clave}>
      {h1(sec.clave === '_general' ? (visita ? 'Lo observado' : 'Datos') : sec.titulo)}
      {sec.campos.map(c => (tipoDe(c) === 'lista' ? lista(c) : campo(c, sec.titulo)))}
    </React.Fragment>
  ));
  const cierre = <>
    {p.trabajos?.trim() ? <>{h1('Trabajos realizados')}<Parrafos texto={p.trabajos} /></> : null}
    {inf.checklist.length > 0 && <>{h1('Verificaciones de cierre')}<Verificaciones lista={inf.checklist} /></>}
    {p.observaciones?.trim() ? <>{h1('Observaciones')}<Parrafos texto={p.observaciones} /></> : null}
  </>;
  p.fotos.forEach(f => sumarFoto(f.url, f.caption));

  return (
    <Document title={`${titulo} ${p.folio}`} author={p.empresa.nombre} language="es-CL">
      <Page size="A4" style={[s.hoja, { paddingHorizontal: MARGEN }]}>
        <Cabecera desde={2} empresa={p.empresa} texto={[`${visita ? 'Informe de visita' : 'Acta de entrega'} ${folio}`, p.referencia, p.cliente.nombre].filter(Boolean).join('  ·  ')} />
        <Pie empresa={p.empresa} />
        <Membrete empresa={p.empresa} rotulo={`DOCUMENTO TÉCNICO  ·  ${folio}`} tipo={titulo} />
        {inf.plantilla_nombre ? <Text style={{ fontFamily: NEGRITA, fontSize: 13, marginBottom: 8 }}>{inf.plantilla_nombre}</Text> : null}
        <Ficha datos={[
          ['Cliente', `${p.cliente.nombre}${p.cliente.rut ? ` — RUT ${p.cliente.rut}` : ''}`],
          ['Ubicación', p.cliente.direccion || ''],
          [visita ? 'Visita' : 'Trabajo', p.referencia || ''],
          [visita ? 'Fecha de visita' : 'Fecha de entrega', `${fechaLarga(p.fecha)}${p.hora ? `, ${p.hora.slice(0, 5)} h` : ''}`],
          ['Responsable técnico', p.responsable || ''],
          ['Informe cerrado', p.completadoAt ? formatDate(p.completadoAt) : ''],
          ['Plantilla', inf.plantilla_codigo ? `${inf.plantilla_codigo}${inf.plantilla_version ? ` · versión ${inf.plantilla_version}` : ''}` : ''],
        ]} />

        {antecedentes}
        {cuerpo}
        {cierre}
        {fotos.length > 0 && <>{h1('Registro fotográfico', 200)}<Fotos fotos={fotos} /></>}

        {visita ? (
          <View wrap={false}>
            <Firmas de={[{ nombre: p.responsable, detalle: [`Responsable técnico — ${p.empresa.nombre}`] }]} />
            <Text style={{ fontSize: 7.6, color: GRIS, lineHeight: 1.45, marginTop: 12 }}>
              Este informe registra un levantamiento técnico en terreno para preparar la propuesta de trabajos. Los datos indicados como
              «Medido» se obtuvieron con instrumento; los demás corresponden a observación visual, a lo declarado por el cliente o a
              estimaciones del técnico, y pueden requerir verificación. No constituye una certificación, un ensayo normativo ni una
              declaración ante la Superintendencia de Electricidad y Combustibles (SEC). No incluye precios.
            </Text>
          </View>
        ) : <Firmas de={[
          { nombre: p.responsable || p.empresa.nombre, detalle: [`Entrega — ${p.empresa.nombre}`] },
          { nombre: p.recibidoPor || 'Recibe conforme', firma: p.firmaUrl, detalle: p.firmadoAt ? [[p.recibidoRut && `RUT ${p.recibidoRut}`, formatDate(p.firmadoAt)].filter(Boolean).join('  ·  '), 'Recibe conforme'] : ['Nombre, RUT y fecha'] },
        ]} />}
      </Page>
    </Document>
  );
}
