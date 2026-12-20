/* eslint-disable jsx-a11y/alt-text -- <Image> de @react-pdf no admite alt */
/**
 * PDF del informe técnico de un servicio (fase 34), con el formato de los informes de InnVolt (IT-0019):
 *   portada con ficha · 1 Antecedentes y tabla de resumen · 2 los puntos con sus fotos, el recuadro de
 *   lo prioritario y la recomendación · 3 lo propuesto o el resultado · 4 limitaciones y firmas.
 * Una sección sin contenido no se imprime y la numeración se corre sola. Sin precios.
 */

import React from 'react';
import { Document, Image, Page, StyleSheet, Text as TextoPDF, View, type TextProps } from '@react-pdf/renderer';
import type { EmpresaInfo } from '@/types';
import { folioServicio, imprimible, lineas, nombreResultado, prioridad, textosPunto, tipoInforme, tituloPunto, type InformeServicio, type Prioridad } from '@/lib/informeServicio';
import { alcance, enLetras, esElectrico, fechaLarga, leyendaPrioridades, limitacionesDe, partidas, puntosDe, situacionDe } from '@/lib/informeServicioDoc';
import { logoDocumento } from '@/lib/logoMarca';

const TINTA = '#111111', GRIS = '#6d6d6d', LINEA = '#d9d9d9', AMARILLO = '#ffc72c', AMBAR = '#b26a00';
const MARGEN = 56.7;
const NEGRITA = 'Helvetica-Bold';
const RUBRO = 'Ingeniería Eléctrica, Automatización y Corrientes Débiles';

const s = StyleSheet.create({
  portada: { paddingTop: 50, paddingHorizontal: MARGEN, fontFamily: 'Helvetica', fontSize: 9.6, color: TINTA },
  page: { paddingTop: 75, paddingBottom: 64, paddingHorizontal: MARGEN, fontFamily: 'Helvetica', fontSize: 9.6, color: TINTA },
  cabeza: { position: 'absolute', top: 24, left: MARGEN, right: MARGEN, height: 35, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', borderBottomWidth: 0.5, borderBottomColor: LINEA, paddingBottom: 7 },
  pie: { position: 'absolute', bottom: 30, left: MARGEN, right: MARGEN, flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 0.5, borderTopColor: LINEA, paddingTop: 7, fontSize: 7, color: GRIS },
  h1: { fontFamily: NEGRITA, fontSize: 12.5, textTransform: 'uppercase', paddingBottom: 8, borderBottomWidth: 2.25, borderBottomColor: AMARILLO, marginBottom: 15 },
  h2: { fontFamily: NEGRITA, fontSize: 10.5, marginTop: 10, marginBottom: 7 },
  // (react-pdf calcula el interlineado con el tamaño del mismo estilo: van siempre juntos.)
  p: { fontSize: 9.6, lineHeight: 1.5, marginBottom: 7 },
  b: { fontFamily: NEGRITA },
  // El borde va en cada fila: si la tabla sigue en otra hoja, no queda un marco vacío.
  tabla: { borderTopWidth: 0.5, borderTopColor: LINEA, marginTop: 3, marginBottom: 7 },
  fila: { flexDirection: 'row', borderWidth: 0.5, borderTopWidth: 0, borderColor: LINEA, minHeight: 21 },
  celda: { paddingVertical: 5, paddingHorizontal: 6, justifyContent: 'center', borderLeftWidth: 0.5, borderLeftColor: LINEA, fontSize: 8.6, lineHeight: 1.3 },
  leyenda: { fontSize: 8, color: GRIS, lineHeight: 1.4, marginBottom: 8 },
  fotos: { flexDirection: 'row', marginBottom: 12 },
  celdaFoto: { width: '50%', alignItems: 'center', paddingHorizontal: 6 },
  pieFoto: { fontFamily: 'Helvetica-Oblique', fontSize: 7.4, color: GRIS, textAlign: 'center', marginTop: 3, lineHeight: 1.3 },
  recuadro: { backgroundColor: '#fff6db', borderLeftWidth: 3.75, borderLeftColor: AMBAR, paddingVertical: 9, paddingHorizontal: 12, marginTop: 4, marginBottom: 12 },
  recuadroTitulo: { fontFamily: NEGRITA, fontSize: 8.2, color: AMBAR, marginBottom: 5 },
  vineta: { flexDirection: 'row', paddingLeft: 11, marginBottom: 5 },
  punto: { width: 3.2, height: 3.2, backgroundColor: AMBAR, marginTop: 5, marginRight: 11 },
  firmas: { flexDirection: 'row', borderWidth: 0.5, borderColor: LINEA, marginTop: 34 },
  firma: { flex: 1, alignItems: 'center', paddingHorizontal: 10, paddingBottom: 8 },
  firmaZona: { height: 46, width: '100%', alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: 0.75, borderBottomColor: TINTA, marginBottom: 6 },
  firmaGris: { fontSize: 7.8, color: GRIS, marginTop: 2 },
});

/** react-pdf corta las palabras con las reglas del inglés: aquí van siempre enteras. */
const entera = (palabra: string | null) => [palabra || ''];
const Text = (p: React.PropsWithChildren<TextProps>) => <TextoPDF hyphenationCallback={entera} {...p} />;

const Parrafos = ({ texto }: { texto?: string | null }) => <>{imprimible(texto || '').split('\n').map(x => x.trim()).filter(Boolean).map((x, i) => <Text key={i} style={s.p}>{x}</Text>)}</>;
const Guia = ({ titulo, texto }: { titulo: string; texto: string }) => texto.trim() ? <Text style={s.p}><Text style={s.b}>{titulo}.</Text>  {imprimible(texto.trim())}</Text> : null;
const Vinetas = ({ lista }: { lista: string[] }) => <>{lista.map((x, i) => <View key={i} style={s.vineta} wrap={false}><View style={s.punto} /><Text style={[s.p, { flex: 1, marginBottom: 0 }]}>{imprimible(x)}</Text></View>)}</>;
const NombrePrioridad = ({ valor }: { valor: Prioridad | '' }) => <Text style={{ fontFamily: NEGRITA, textAlign: 'center', color: prioridad(valor)?.color || GRIS }}>{prioridad(valor)?.nombre || '—'}</Text>;

/** `ancho`: puntos; sin él, la columna toma lo que sobra. */
interface Columna { titulo: string; ancho?: number; centro?: boolean }
function Tabla({ columnas, filas }: { columnas: Columna[]; filas: React.ReactNode[][] }) {
  const caja = (c: Columna, j: number) => [s.celda, c.ancho ? { width: c.ancho } : { flex: 1 }, j === 0 ? { borderLeftWidth: 0 } : {}];
  return (
    <View style={s.tabla} wrap={filas.length > 4}>
      <View style={[s.fila, { backgroundColor: TINTA }]} wrap={false} minPresenceAhead={40}>
        {columnas.map((c, j) => <View key={j} style={caja(c, j)}><Text style={{ fontFamily: NEGRITA, color: '#ffffff', textAlign: c.centro ? 'center' : 'left' }}>{c.titulo}</Text></View>)}
      </View>
      {filas.map((f, i) => (
        <View key={i} style={[s.fila, i % 2 ? { backgroundColor: '#f7f7f7' } : {}]} wrap={false}>
          {f.map((x, j) => <View key={j} style={caja(columnas[j], j)}>{typeof x === 'string' ? <Text style={columnas[j].centro ? { textAlign: 'center' } : {}}>{imprimible(x)}</Text> : x}</View>)}
        </View>
      ))}
    </View>
  );
}

export interface FotoPDF { src: string; caption: string }
/** Las fotos de a dos, completas (sin recortar). Una sola va más grande, al centro. */
function Fotos({ fotos }: { fotos: FotoPDF[] }) {
  if (fotos.length === 1) {
    return <View style={{ alignItems: 'center', marginTop: 4, marginBottom: 12 }} wrap={false}><Image src={fotos[0].src} style={{ width: 260, height: 180, objectFit: 'contain' }} />{fotos[0].caption ? <Text style={s.pieFoto}>{imprimible(fotos[0].caption)}</Text> : null}</View>;
  }
  const filas = Array.from({ length: Math.ceil(fotos.length / 2) }, (_, i) => fotos.slice(i * 2, i * 2 + 2));
  return (
    <View style={{ marginTop: 4 }}>
      {filas.map((f, i) => (
        <View key={i} style={s.fotos} wrap={false}>
          {f.map((x, j) => <View key={j} style={s.celdaFoto}><Image src={x.src} style={{ width: 174, height: 131.5, objectFit: 'contain' }} />{x.caption ? <Text style={s.pieFoto}>{imprimible(x.caption)}</Text> : null}</View>)}
        </View>
      ))}
    </View>
  );
}

export interface InformeServicioPDFProps {
  empresa: EmpresaInfo;
  d: InformeServicio;
  responsable: { nombre: string; cargo: string };
  /** La cotización o la visita de la que nace. */
  documento?: string | null;
  /** Las fotos listas para imprimir, por su path. */
  fotos: Record<string, string>;
  firma?: string | null;
}

export default function InformeServicioPDF({ empresa, d, responsable, documento, fotos, firma }: InformeServicioPDFProps) {
  const def = tipoInforme(d.tipo);
  const folio = `${folioServicio(d.folio)}${d.estado === 'borrador' ? ' · BORRADOR' : ''}`;
  const titulo = imprimible(d.titulo.trim() || def.nombre);
  const direccion = imprimible(d.direccion?.trim() || '');
  const logo = logoDocumento(empresa);
  const contacto = [empresa.telefono, empresa.email, empresa.website?.replace(/^https?:\/\//, '')].filter(Boolean).join('  ·  ');
  const elaborado = `${empresa.nombre}${empresa.rut ? ` — RUT ${empresa.rut}` : ''}`;

  const puntos = puntosDe(d);
  const propuestas = partidas(d);
  const pasos = lineas(d.proximos_pasos);
  const conclusion = d.conclusion?.trim() || d.notas_cierre?.trim();
  const materiales = d.materiales.filter(m => m.descripcion.trim());
  const horas = [d.hora_inicio, d.hora_termino].filter(Boolean).map(h => h!.slice(0, 5)).join(' a ');
  const ficha = ([
    ['Cliente', `${d.cliente_nombre}${d.cliente_rut ? ` — RUT ${d.cliente_rut}` : ''}`],
    ['Ubicación', direccion],
    [def.trabajo ? 'Instalación intervenida' : 'Instalación inspeccionada', d.instalacion],
    ['Fecha de visita', `${mayuscula(fechaLarga(d.fecha, true))}${horas ? `, ${horas} h` : ''}`],
    ['Fecha de emisión', fechaLarga(d.terminado_at ? new Date(d.terminado_at).toLocaleDateString('en-CA') : new Date().toLocaleDateString('en-CA'))],
    ['Responsable técnico', [responsable.nombre, responsable.cargo].filter(Boolean).join(' — ')],
    ['Elaborado por', elaborado],
    ['Documento asociado', documento],
  ] as [string, string | null | undefined][]).filter(([, v]) => v?.trim());

  // Un informe largo abre cada sección en su hoja; uno corto corre de seguido para no salir casi vacío.
  const salto = puntos.length > 3;
  let seccion = 0;
  const h1 = (nombre: string) => {
    const primera = ++seccion === 1;
    return <Text style={[s.h1, primera || salto ? {} : { marginTop: 16 }]} break={!primera && salto} minPresenceAhead={70}>{`${seccion}.  ${nombre}`}</Text>;
  };
  const columnasPropuesta: Columna[] = [{ titulo: 'Partida', ancho: 131 }, { titulo: 'Descripción' }, { titulo: 'Prioridad', ancho: 65, centro: true }];
  const tablaPropuesta = <Tabla columnas={columnasPropuesta} filas={propuestas.map(x => [x.titulo, x.descripcion, <NombrePrioridad key="p" valor={x.prioridad} />])} />;

  return (
    <Document title={`Informe técnico ${folioServicio(d.folio)} — ${titulo}`} author={empresa.nombre} language="es-CL">
      <Page size="A4" style={s.portada}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', borderBottomWidth: 3, borderBottomColor: AMARILLO, paddingBottom: 17, marginBottom: 20, minHeight: 80 }}>
          <View>
            <Text style={{ fontSize: 8, color: GRIS, marginBottom: 6 }}>DOCUMENTO TÉCNICO  ·  {folio}</Text>
            <Text style={{ fontFamily: NEGRITA, fontSize: 23 }}>INFORME TÉCNICO</Text>
          </View>
          {logo ? <Image src={logo} style={{ width: 150, height: 52, objectFit: 'contain', objectPosition: 'right' }} /> : null}
        </View>
        <Text style={{ fontSize: 11.5, lineHeight: 1.35 }}>{imprimible(d.subtitulo?.trim() || def.nombre)}</Text>
        <Text style={{ fontFamily: NEGRITA, fontSize: 14, lineHeight: 1.35, marginTop: 5 }}>{titulo}</Text>
        {direccion ? <Text style={{ fontSize: 10, color: GRIS, marginTop: 5 }}>{direccion}</Text> : null}
        <View style={[s.tabla, { marginTop: 30 }]}>
          {ficha.map(([k, v]) => (
            <View key={k} style={[s.fila, { minHeight: 24.3 }]} wrap={false}>
              <View style={[s.celda, { width: 135, borderLeftWidth: 0, backgroundColor: '#f2f2f2', paddingHorizontal: 7 }]}><Text style={{ fontFamily: NEGRITA, fontSize: 9 }}>{k}</Text></View>
              <View style={[s.celda, { flex: 1, paddingHorizontal: 7 }]}><Text style={{ fontSize: 9.6 }}>{imprimible(v!)}</Text></View>
            </View>
          ))}
        </View>
        <View style={{ position: 'absolute', bottom: 30, left: MARGEN, right: MARGEN, borderTopWidth: 0.5, borderTopColor: LINEA, paddingTop: 8, fontSize: 8, color: GRIS, lineHeight: 1.45 }}>
          <Text><Text style={{ fontFamily: NEGRITA, color: TINTA }}>{empresa.nombre}</Text>  ·  {RUBRO}  ·  Santiago, Chile</Text>
          <Text>{contacto}</Text>
        </View>
      </Page>

      <Page size="A4" style={s.page}>
        <View style={s.cabeza} fixed>
          {logo ? <Image src={logo} style={{ width: 72, height: 25, objectFit: 'contain', objectPosition: 'left' }} /> : <Text />}
          <Text style={{ fontSize: 7, color: GRIS, maxWidth: 380, textAlign: 'right' }}>{[`Informe Técnico ${folio}`, titulo, direccion].filter(Boolean).join('  ·  ')}</Text>
        </View>
        <View style={s.pie} fixed>
          <Text>{[empresa.nombre, empresa.rut && `RUT ${empresa.rut}`, empresa.telefono, empresa.email, empresa.website?.replace(/^https?:\/\//, '')].filter(Boolean).join(' · ')}</Text>
          <Text render={({ pageNumber, totalPages }) => `Pág. ${pageNumber} de ${totalPages}`} />
        </View>

        {h1('Antecedentes y objetivo')}
        <Text style={s.p}>El <Text style={s.b}>{fechaLarga(d.fecha, true)}</Text> se realizó {def.visita}{direccion ? <> en <Text style={s.b}>{direccion}</Text></> : ''}.</Text>
        <Parrafos texto={d.resumen || d.motivo} />
        <Parrafos texto={alcance(d)} />
        {puntos.length > 1 && <>
          <Text style={s.h2} minPresenceAhead={90}>1.1  Resumen de lo {def.trabajo ? 'realizado' : 'observado'}</Text>
          <Text style={s.p}>La siguiente tabla resume los {enLetras(puntos.length)} puntos {def.trabajo ? 'atendidos' : 'revisados y el orden sugerido para abordarlos'}. El detalle de cada uno se presenta en la sección 2.</Text>
          <Tabla columnas={[{ titulo: 'Punto', ancho: 45, centro: true }, { titulo: 'Elemento', ancho: 125 }, { titulo: def.trabajo ? 'Situación' : 'Situación observada' }, { titulo: 'Prioridad', ancho: 65, centro: true }]}
            filas={puntos.map((p, i) => [`2.${i + 1}`, <Text key="t" style={s.b}>{imprimible(tituloPunto(p, i + 1, def))}</Text>, situacionDe(p), <NombrePrioridad key="p" valor={p.prioridad} />])} />
          {leyendaPrioridades(d).length > 0 && <Text style={s.leyenda}>{leyendaPrioridades(d).map(x => <Text key={x.clave}><Text style={{ fontFamily: NEGRITA, color: x.color }}>{x.nombre}:</Text> {x.significa}.   </Text>)}</Text>}
        </>}

        {h1(def.seccion)}
        {puntos.map((p, i) => {
          const t = textosPunto(p);
          const suyas = p.fotos.flatMap(f => (fotos[f.path] ? [{ src: fotos[f.path], caption: f.caption }] : []));
          const urgente = p.prioridad === 'alta';
          const [primero, ...resto] = t.observacion.trim().split('\n');
          return (
            <View key={p.id} style={i ? { marginTop: 6 } : {}}>
              {/* El título no se separa de su primer párrafo. */}
              <View wrap={false}>
                <Text style={[s.h2, i ? {} : { marginTop: 0 }]}>{`2.${i + 1}  ${imprimible(tituloPunto(p, i + 1, def))}`}</Text>
                <Parrafos texto={primero} />
              </View>
              <Parrafos texto={resto.join('\n')} />
              <Guia titulo="Trabajo realizado" texto={t.trabajo} />
              {!urgente && <Parrafos texto={t.riesgo} />}
              {suyas.length > 0 && <Fotos fotos={suyas} />}
              {urgente && t.riesgo.trim() !== '' && (
                <View style={s.recuadro} wrap={false}><Text style={s.recuadroTitulo}>POR QUÉ ESTE PUNTO ES PRIORITARIO</Text><Text style={{ fontSize: 9.2, lineHeight: 1.45 }}>{imprimible(t.riesgo.trim())}</Text></View>
              )}
              <Guia titulo="Recomendación" texto={t.recomendacion} />
            </View>
          );
        })}

        {!def.trabajo && (propuestas.length > 0 || pasos.length > 0) && <>
          {h1(esElectrico(d) ? 'Normalización propuesta' : 'Trabajos propuestos')}
          {propuestas.length > 0 && <>
            <Text style={s.p}>Los trabajos recomendados se agrupan en las siguientes partidas, ordenadas según su prioridad. La cotización detallada de cada una se prepara a partir del levantamiento en terreno.</Text>
            {tablaPropuesta}
          </>}
          {pasos.length > 0 && <><Text style={s.h2} minPresenceAhead={40}>{seccion}.1  Consideraciones de ejecución</Text><Vinetas lista={pasos} /></>}
        </>}
        {def.trabajo && (!!d.resultado || !!conclusion || materiales.length > 0 || propuestas.length > 0 || pasos.length > 0) && <>
          {h1('Resultado del servicio')}
          {d.resultado && <Guia titulo="Resultado" texto={`${nombreResultado(d.resultado)}.`} />}
          <Parrafos texto={conclusion} />
          {materiales.length > 0 && <><Text style={s.h2} minPresenceAhead={50}>Materiales utilizados</Text><Tabla columnas={[{ titulo: 'Material' }, { titulo: 'Cantidad', ancho: 90, centro: true }]} filas={materiales.map(m => [m.descripcion, m.cantidad || '—'])} /></>}
          {propuestas.length > 0 && <><Text style={s.h2} minPresenceAhead={50}>Trabajos recomendados</Text>{tablaPropuesta}</>}
          {pasos.length > 0 && <><Text style={s.h2} minPresenceAhead={40}>Próximos pasos</Text><Vinetas lista={pasos} /></>}
        </>}

        {h1('Observaciones y limitaciones')}
        {limitacionesDe(d).split('\n').map(x => x.trim()).filter(Boolean).map((x, i) => {
          const m = x.match(/^([^.:]{3,40})[.:]\s+(.+)$/);
          return m ? <Text key={i} style={s.p}><Text style={s.b}>{imprimible(m[1])}.</Text> {imprimible(m[2])}</Text> : <Text key={i} style={s.p}>{imprimible(x)}</Text>;
        })}
        <View style={s.firmas} wrap={false}>
          <View style={s.firma}>
            <View style={s.firmaZona} />
            {responsable.nombre ? <Text style={s.b}>{imprimible(responsable.nombre)}</Text> : null}
            {responsable.cargo ? <Text style={s.firmaGris}>{imprimible(responsable.cargo)}</Text> : null}
            <Text style={s.firmaGris}>Responsable técnico — {empresa.nombre}</Text>
          </View>
          <View style={[s.firma, { borderLeftWidth: 0.5, borderLeftColor: LINEA }]}>
            <View style={s.firmaZona}>{firma ? <Image src={firma} style={{ height: 42, width: 160, objectFit: 'contain' }} /> : null}</View>
            <Text style={s.b}>{imprimible(d.recibido_por?.trim() || 'Recepción del cliente')}</Text>
            <Text style={s.firmaGris}>{d.firmado_at ? [d.recibido_rut && `RUT ${d.recibido_rut}`, fechaLarga(new Date(d.firmado_at).toLocaleDateString('en-CA'))].filter(Boolean).join('  ·  ') : 'Nombre, RUT y fecha'}</Text>
            {d.firmado_at ? <Text style={s.firmaGris}>Recepción del cliente</Text> : null}
          </View>
        </View>
      </Page>
    </Document>
  );
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
