/**
 * Cotización para el cliente desde la Calculadora HH (fase 23). PDF propio del módulo, con las piezas de
 * todos los documentos. Muestra los entregables con su precio (sin horas, multiplicadores ni personas),
 * el total neto en UF y en pesos, el IVA, el total, la UF de referencia con su fecha y la validez.
 */

import { Document, Page, View } from '@react-pdf/renderer';
import type { EmpresaInfo } from '@/types';
import type { Entregable } from '@/lib/hh/calculo';
import { Cabecera, Ficha, FilaTabla, FONDO, MARGEN_ANGOSTO as MARGEN, Membrete, NEGRITA, Pie, Recuadro, s, Tabla, Text, TINTA, type Columna } from '@/components/pdf/base';
import { fechaLarga } from '@/lib/informeServicioDoc';
import { sumarDias } from '@/utils';

export interface DatosCotizacionHH {
  titulo: string;
  cliente: string;
  /** AAAA-MM-DD */
  fecha: string;
  validezDias: number;
  entregables: Entregable[];
  netoCLP: number;
  netoUF: number;
  iva: number;
  ivaPct: number;
  total: number;
  uf: number;
  /** AAAA-MM-DD */
  ufFecha: string;
  urgencia: boolean;
}

const clp = (v: number) => `$${Math.round(v).toLocaleString('es-CL')}`;
const dosDecimales = (v: number) => v.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cant = (v: number) => v.toLocaleString('es-CL', { maximumFractionDigits: 2 });
const TOTALES: Columna[] = [{ titulo: '' }, { titulo: '', ancho: 110, alinea: 'right' }];
const blanco = { fontFamily: NEGRITA, fontSize: 10.5, color: '#ffffff' };

export default function CotizacionHHPDF({ datos, empresa }: { datos: DatosCotizacionHH; empresa: EmpresaInfo }) {
  return (
    <Document title={`Cotización · ${datos.titulo}`} author={empresa.nombre} language="es-CL">
      <Page size="A4" style={[s.hoja, { paddingHorizontal: MARGEN }]}>
        <Cabecera desde={2} empresa={empresa} texto={`Cotización  ·  ${datos.titulo}`} margen={MARGEN} />
        <Pie empresa={empresa} margen={MARGEN} />
        <Membrete empresa={empresa} rotulo="DOCUMENTO COMERCIAL" tipo="COTIZACIÓN" />
        <Text style={{ fontFamily: NEGRITA, fontSize: 13, lineHeight: 1.35, marginBottom: 8 }}>{datos.titulo}</Text>
        <Ficha
          datos={[['Cliente', datos.cliente], ['Emisión', fechaLarga(datos.fecha)], ['Válida hasta', `${fechaLarga(sumarDias(datos.fecha, datos.validezDias))} (${datos.validezDias} días)`]]}
          derecha={[['Elaborado por', empresa.nombre], ['RUT', empresa.rut], ['Dirección', empresa.direccion || '']]} />
        <Tabla compacta repetir
          columnas={[{ titulo: 'N°', ancho: 26, alinea: 'center' }, { titulo: 'Entregable' }, { titulo: 'Cantidad', ancho: 72, alinea: 'right' }, { titulo: 'Neto UF', ancho: 72, alinea: 'right' }, { titulo: 'Neto en pesos', ancho: 84, alinea: 'right' }]}
          filas={datos.entregables.map((e, i) => [String(i + 1), e.descripcion, `${cant(e.cantidad)}${e.unidad ? ` ${e.unidad}` : ''}`, dosDecimales(e.uf), clp(e.clp)])} />
        <View style={[s.tabla, { width: 260, alignSelf: 'flex-end', marginBottom: 14 }]} wrap={false}>
          <FilaTabla compacta columnas={TOTALES} celdas={['Total neto en UF', `${dosDecimales(datos.netoUF)} UF`]} />
          <FilaTabla compacta columnas={TOTALES} celdas={['Total neto en pesos', clp(datos.netoCLP)]} />
          <FilaTabla compacta columnas={TOTALES} celdas={[`IVA (${Math.round(datos.ivaPct * 100)} %)`, clp(datos.iva)]} fondo={FONDO} />
          <FilaTabla columnas={TOTALES} celdas={[<Text key="t" style={blanco}>TOTAL</Text>, <Text key="v" style={[blanco, { textAlign: 'right' }]}>{clp(datos.total)}</Text>]} fondo={TINTA} />
        </View>
        <Recuadro tono="gris" titulo="VALORES">
          <Text style={{ fontSize: 8.6, lineHeight: 1.45 }}>Valores netos en UF. El monto en pesos se calculó con la UF de ${dosDecimales(datos.uf)} del {fechaLarga(datos.ufFecha)}.</Text>
          {datos.urgencia && <Text style={{ fontSize: 8.6, lineHeight: 1.45 }}>Incluye el recargo por atención urgente o en fin de semana.</Text>}
        </Recuadro>
      </Page>
    </Document>
  );
}
