/**
 * PDF del informe técnico de un servicio (fase 34), con el formato de los informes de InnVolt (IT-0019):
 *   portada con ficha · 1 Antecedentes y tabla de resumen · 2 los puntos con sus fotos, el recuadro de
 *   lo prioritario y la recomendación · 3 lo propuesto o el resultado · 4 limitaciones y firmas.
 * Una sección sin contenido no se imprime y la numeración se corre sola. Sin precios.
 */

import React from 'react';
import { Document, Page, StyleSheet, View } from '@react-pdf/renderer';
import type { EmpresaInfo } from '@/types';
import { AMBAR, Cabecera, Ficha, Firmas, Fotos, GRIS, MARGEN, Membrete, NEGRITA, Parrafos as ParrafosSimples, Pie, PiePortada, Recuadro, s, Subtitulo, Tabla, Text, Titulo, type Columna } from '@/components/pdf/base';
import { folioServicio, imprimible, lineas, nombreResultado, prioridad, textosPunto, tipoInforme, tituloPunto, type InformeServicio, type Prioridad } from '@/lib/informeServicio';
import { alcance, enLetras, esElectrico, fechaLarga, leyendaPrioridades, limitacionesDe, partidas, puntosDe, situacionDe } from '@/lib/informeServicioDoc';

const propio = StyleSheet.create({
  leyenda: { fontSize: 8, color: GRIS, lineHeight: 1.4, marginBottom: 8 },
  vineta: { flexDirection: 'row', paddingLeft: 11, marginBottom: 5 },
  punto: { width: 3.2, height: 3.2, backgroundColor: AMBAR, marginTop: 5, marginRight: 11 },
});

const Parrafos = ({ texto }: { texto?: string | null }) => <ParrafosSimples texto={imprimible(texto || '')} />;
const Guia = ({ titulo, texto }: { titulo: string; texto: string }) => texto.trim() ? <Text style={s.p}><Text style={s.b}>{titulo}.</Text>  {imprimible(texto.trim())}</Text> : null;
const Vinetas = ({ lista }: { lista: string[] }) => <>{lista.map((x, i) => <View key={i} style={propio.vineta} wrap={false}><View style={propio.punto} /><Text style={[s.p, { flex: 1, marginBottom: 0 }]}>{imprimible(x)}</Text></View>)}</>;
const NombrePrioridad = ({ valor }: { valor: Prioridad | '' }) => <Text style={{ fontFamily: NEGRITA, textAlign: 'center', color: prioridad(valor)?.color || GRIS }}>{prioridad(valor)?.nombre || '—'}</Text>;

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
  ] as [string, string | null | undefined][]).map(([k, v]): [string, string] => [k, imprimible(v || '')]);

  // Un informe largo abre cada sección en su hoja; uno corto corre de seguido para no salir casi vacío.
  const salto = puntos.length > 3;
  let seccion = 0;
  const h1 = (nombre: string) => {
    const primera = ++seccion === 1;
    return <Titulo style={primera || salto ? {} : { marginTop: 16 }} break={!primera && salto}>{`${seccion}.  ${nombre}`}</Titulo>;
  };
  const columnasPropuesta: Columna[] = [{ titulo: 'Partida', ancho: 131 }, { titulo: 'Descripción' }, { titulo: 'Prioridad', ancho: 65, alinea: 'center' }];
  const tablaPropuesta = <Tabla columnas={columnasPropuesta} filas={propuestas.map(x => [x.titulo, x.descripcion, <NombrePrioridad key="p" valor={x.prioridad} />])} />;

  return (
    <Document title={`Informe técnico ${folioServicio(d.folio)} — ${titulo}`} author={empresa.nombre} language="es-CL">
      <Page size="A4" style={[s.hoja, { paddingTop: 50, paddingHorizontal: MARGEN }]}>
        <Membrete portada empresa={empresa} rotulo={`DOCUMENTO TÉCNICO  ·  ${folio}`} tipo="INFORME TÉCNICO" />
        <Text style={{ fontSize: 11.5, lineHeight: 1.35 }}>{imprimible(d.subtitulo?.trim() || def.nombre)}</Text>
        <Text style={{ fontFamily: NEGRITA, fontSize: 14, lineHeight: 1.35, marginTop: 5 }}>{titulo}</Text>
        {direccion ? <Text style={{ fontSize: 10, color: GRIS, marginTop: 5 }}>{direccion}</Text> : null}
        <View style={{ marginTop: 27 }}><Ficha datos={ficha} /></View>
        <PiePortada empresa={empresa} />
      </Page>

      <Page size="A4" style={[s.hoja, { paddingHorizontal: MARGEN }]}>
        <Cabecera empresa={empresa} texto={[`Informe Técnico ${folio}`, titulo, direccion].filter(Boolean).join('  ·  ')} />
        <Pie empresa={empresa} />

        {h1('Antecedentes y objetivo')}
        <Text style={s.p}>El <Text style={s.b}>{fechaLarga(d.fecha, true)}</Text> se realizó {def.visita}{direccion ? <> en <Text style={s.b}>{direccion}</Text></> : ''}.</Text>
        <Parrafos texto={d.resumen || d.motivo} />
        <Parrafos texto={alcance(d)} />
        {puntos.length > 1 && <>
          <Subtitulo minPresenceAhead={90}>1.1  Resumen de lo {def.trabajo ? 'realizado' : 'observado'}</Subtitulo>
          <Text style={s.p}>La siguiente tabla resume los {enLetras(puntos.length)} puntos {def.trabajo ? 'atendidos' : 'revisados y el orden sugerido para abordarlos'}. El detalle de cada uno se presenta en la sección 2.</Text>
          <Tabla columnas={[{ titulo: 'Punto', ancho: 45, alinea: 'center' }, { titulo: 'Elemento', ancho: 125 }, { titulo: def.trabajo ? 'Situación' : 'Situación observada' }, { titulo: 'Prioridad', ancho: 65, alinea: 'center' }]}
            filas={puntos.map((p, i) => [`2.${i + 1}`, <Text key="t" style={s.b}>{imprimible(tituloPunto(p, i + 1, def))}</Text>, situacionDe(p), <NombrePrioridad key="p" valor={p.prioridad} />])} />
          {leyendaPrioridades(d).length > 0 && <Text style={propio.leyenda}>{leyendaPrioridades(d).map(x => <Text key={x.clave}><Text style={{ fontFamily: NEGRITA, color: x.color }}>{x.nombre}:</Text> {x.significa}.   </Text>)}</Text>}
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
                <Recuadro titulo="POR QUÉ ESTE PUNTO ES PRIORITARIO"><Text style={{ fontSize: 9.2, lineHeight: 1.45 }}>{imprimible(t.riesgo.trim())}</Text></Recuadro>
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
          {pasos.length > 0 && <><Subtitulo minPresenceAhead={40}>{seccion}.1  Consideraciones de ejecución</Subtitulo><Vinetas lista={pasos} /></>}
        </>}
        {def.trabajo && (!!d.resultado || !!conclusion || materiales.length > 0 || propuestas.length > 0 || pasos.length > 0) && <>
          {h1('Resultado del servicio')}
          {d.resultado && <Guia titulo="Resultado" texto={`${nombreResultado(d.resultado)}.`} />}
          <Parrafos texto={conclusion} />
          {materiales.length > 0 && <><Subtitulo>Materiales utilizados</Subtitulo><Tabla columnas={[{ titulo: 'Material' }, { titulo: 'Cantidad', ancho: 90, alinea: 'center' }]} filas={materiales.map(m => [m.descripcion, m.cantidad || '—'])} /></>}
          {propuestas.length > 0 && <><Subtitulo>Trabajos recomendados</Subtitulo>{tablaPropuesta}</>}
          {pasos.length > 0 && <><Subtitulo minPresenceAhead={40}>Próximos pasos</Subtitulo><Vinetas lista={pasos} /></>}
        </>}

        {h1('Observaciones y limitaciones')}
        {limitacionesDe(d).split('\n').map(x => x.trim()).filter(Boolean).map((x, i) => {
          const m = x.match(/^([^.:]{3,40})[.:]\s+(.+)$/);
          return m ? <Text key={i} style={s.p}><Text style={s.b}>{imprimible(m[1])}.</Text> {imprimible(m[2])}</Text> : <Text key={i} style={s.p}>{imprimible(x)}</Text>;
        })}
        <Firmas de={[
          { nombre: responsable.nombre, detalle: [responsable.cargo, `Responsable técnico — ${empresa.nombre}`] },
          { nombre: d.recibido_por?.trim() || 'Recepción del cliente', firma, detalle: d.firmado_at
            ? [[d.recibido_rut && `RUT ${d.recibido_rut}`, fechaLarga(new Date(d.firmado_at).toLocaleDateString('en-CA'))].filter(Boolean).join('  ·  '), 'Recepción del cliente']
            : ['Nombre, RUT y fecha'] },
        ]} />
      </Page>
    </Document>
  );
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
