/* eslint-disable jsx-a11y/alt-text -- <Image> de @react-pdf no admite alt */
/**
 * La rendición de una persona en un período (TecApp 3.8.0, adaptada a los fondos de la fase 19):
 * el fondo al empezar y al terminar, lo entregado y lo devuelto, cada gasto con lo que salió del
 * fondo y lo que puso de su bolsillo, lo que se le debe, la declaración de quien rinde y un
 * recuadro para contabilidad. Al final, una hoja por boleta, con la foto grande y el número del gasto.
 */

import { Document, Image, Page, View } from '@react-pdf/renderer';
import type { EmpresaInfo } from '@/types';
import { Cabecera, Cajas, Ficha, Firmas, GRIS, MARGEN_ANGOSTO as MARGEN, Membrete, NEGRITA, Pie, Recuadro, s, Tabla, Text, Titulo } from '@/components/pdf/base';
import { folioMovimiento, NOMBRE_MOVIMIENTO, type MovimientoFondo } from '@/lib/fondos';
import { formatDate as fecha } from '@/utils';
import { pesos } from '@/lib/pesos';

export interface GastoRendido {
  id: string; fecha: string; categoria: string; descripcion: string | null; destino: string;
  monto: number; delFondo: number; propio: number; empresa: boolean; observado: boolean; sinBoleta: boolean;
  /** La imagen de la boleta (o null). `enPdf`: tiene respaldo, pero no se pudo poner como imagen. */
  boleta: string | null; enPdf?: boolean;
}
export interface DatosRendicion {
  persona: string; desde: string; hasta: string; generada: string;
  fondoInicio: number; fondoFin: number; deudaInicio: number; deudaFin: number;
  movimientos: MovimientoFondo[]; gastos: GastoRendido[];
}


const hoja = [s.hoja, { paddingHorizontal: MARGEN }];
const titulo = { fontSize: 11, marginTop: 10, marginBottom: 9, paddingBottom: 6 };
const nota = { fontSize: 8.8, color: GRIS, marginBottom: 8 };
const cuadre = { ...s.p, fontSize: 8.8, marginBottom: 4 };

export default function RendicionPDF({ datos, empresa }: { datos: DatosRendicion; empresa: EmpresaInfo }) {
  const gastos = datos.gastos.map((g, i) => ({ ...g, n: i + 1 }));
  const conBoleta = gastos.filter(g => g.boleta);
  const suma = (k: 'monto' | 'delFondo' | 'propio') => gastos.reduce((t, g) => t + g[k], 0);
  const signo = (m: MovimientoFondo) => (m.tipo === 'entrega' ? '+ ' : m.tipo === 'devolucion' || m.tipo === 'compensacion' ? '- ' : '');
  const periodo = `${fecha(datos.desde)} al ${fecha(datos.hasta)}`;
  const nombre = `Rendición de ${datos.persona} · ${periodo}`;
  // Lo que cuadra los saldos del período (entregas menos devoluciones, y lo pagado de lo que puso).
  const netoFondo = datos.fondoFin - datos.fondoInicio + suma('delFondo');
  const pagado = datos.deudaInicio + gastos.filter(g => !g.observado).reduce((t, g) => t + g.propio, 0) - datos.deudaFin;
  return (
    <Document title={nombre} author={empresa.nombre} language="es-CL">
      <Page size="A4" style={hoja}>
        <Cabecera desde={2} empresa={empresa} texto={nombre} margen={MARGEN} />
        <Pie empresa={empresa} margen={MARGEN} />
        <Membrete empresa={empresa} rotulo={`DOCUMENTO INTERNO  ·  EMITIDO EL ${fecha(datos.generada)}`} tipo="RENDICIÓN DE GASTOS" />
        <Ficha datos={[['Rinde', datos.persona], ['Período', periodo]]} derecha={[['Empresa', empresa.nombre], ['RUT', empresa.rut || '']]} />
        <Cajas datos={[['Fondo al empezar', pesos(datos.fondoInicio)], ['Gastado del fondo', pesos(suma('delFondo'))], ['Fondo al terminar', pesos(datos.fondoFin)], ['Se le debe al final', pesos(datos.deudaFin)]]} />
        {gastos.some(g => g.observado) && <Recuadro titulo="HAY GASTOS OBSERVADOS"><Text style={{ fontSize: 8.8 }}>No se pagan hasta corregirlos.</Text></Recuadro>}

        <Titulo style={titulo}>Dinero entregado y devuelto</Titulo>
        {datos.movimientos.length === 0 ? <Text style={nota}>Sin movimientos en el período.</Text>
          : <Tabla compacta columnas={[{ titulo: 'Fecha', ancho: 56 }, { titulo: 'N°', ancho: 52 }, { titulo: 'Movimiento' }, { titulo: 'Monto', ancho: 72, alinea: 'right' }]}
            filas={datos.movimientos.map(m => [fecha(m.fecha), folioMovimiento(m.folio),
              [NOMBRE_MOVIMIENTO[m.tipo], m.nota, m.motivo, m.estado === 'por_confirmar' && 'por confirmar', m.revertido && 'revertido'].filter(Boolean).join(' · '),
              `${signo(m)}${pesos(m.monto)}`])} />}

        <Titulo style={titulo}>Gastos ({gastos.length})</Titulo>
        {gastos.length === 0 ? <Text style={nota}>Sin gastos en el período.</Text>
          : <Tabla compacta repetir
            columnas={[{ titulo: 'N°', ancho: 24, alinea: 'center' }, { titulo: 'Fecha', ancho: 56 }, { titulo: 'Detalle' }, { titulo: 'Trabajo', ancho: 50 }, { titulo: 'Boleta', ancho: 52 },
              { titulo: 'Del fondo', ancho: 58, alinea: 'right' }, { titulo: 'Puso', ancho: 58, alinea: 'right' }, { titulo: 'Total', ancho: 60, alinea: 'right' }]}
            filas={gastos.map(g => [String(g.n), fecha(g.fecha),
              [g.categoria, g.descripcion, g.empresa && 'tarjeta de la empresa', g.observado && 'OBSERVADO'].filter(Boolean).join(' · '),
              g.destino, g.boleta ? 'Adjunta' : g.enPdf ? 'En la app' : g.sinBoleta ? 'Sin boleta' : '—', g.delFondo ? pesos(g.delFondo) : '', g.propio ? pesos(g.propio) : '',
              <Text key="t" style={{ fontFamily: NEGRITA, textAlign: 'right' }}>{pesos(g.monto)}</Text>])}
            total={['', '', 'Total del período', '', '', pesos(suma('delFondo')), pesos(suma('propio')), pesos(suma('monto'))]} />}

        <View wrap={false}>
          <Titulo style={titulo}>Cuadre</Titulo>
          <Text style={cuadre}><Text style={s.b}>Fondo.</Text> {pesos(datos.fondoInicio)} al empezar + {pesos(netoFondo)} entregado (menos lo devuelto) - {pesos(suma('delFondo'))} gastado del fondo = {pesos(datos.fondoFin)} al terminar.</Text>
          <Text style={cuadre}><Text style={s.b}>Lo que puso.</Text> Se le debían {pesos(datos.deudaInicio)} al empezar + {pesos(suma('propio'))} que puso en el período - {pesos(pagado)} que se le pagó = se le deben {pesos(datos.deudaFin)} al terminar.</Text>
          <Text style={cuadre}><Text style={s.b}>Declaración.</Text> Quien rinde declara que estos gastos son reales, del trabajo indicado, y que los respaldos son los originales.</Text>
          <Firmas separacion={12} de={[{ nombre: datos.persona, detalle: ['Quien rinde'] }, { nombre: 'Contabilidad', detalle: ['Revisado por, fecha y observaciones'] }]} />
        </View>
      </Page>
      {conBoleta.map(g => (
        <Page key={g.id} size="A4" style={hoja}>
          <Cabecera empresa={empresa} texto={nombre} margen={MARGEN} />
          <Pie empresa={empresa} margen={MARGEN} />
          <Titulo style={{ fontSize: 11, marginBottom: 9, paddingBottom: 6 }}>Boleta del gasto {g.n}</Titulo>
          <Text style={{ fontFamily: NEGRITA, marginBottom: 3 }}>{[fecha(g.fecha), pesos(g.monto), g.categoria, g.descripcion].filter(Boolean).join(' · ')}</Text>
          <Text style={nota}>{g.destino}{g.empresa ? ' · tarjeta de la empresa' : g.propio && g.delFondo ? ` · ${pesos(g.delFondo)} del fondo y ${pesos(g.propio)} de su bolsillo` : g.propio ? ' · de su bolsillo' : ' · del fondo'}</Text>
          <Image src={g.boleta!} style={{ width: '100%', height: 600, objectFit: 'contain' }} />
        </Page>
      ))}
    </Document>
  );
}
