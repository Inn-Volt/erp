/**
 * Solicitud de precios a proveedor (del cotizador de antes): los materiales de la cotización, con
 * el mismo producto de varias partidas en una sola fila, y las columnas de precio en blanco para
 * que el proveedor las llene. No lleva el nombre del cliente (solo la referencia IV-…): el
 * proveedor no necesita saber para quién es.
 */

import { Document, Page } from '@react-pdf/renderer';
import type { EmpresaInfo } from '@/types';
import type { MaterialPedido } from '@/lib/cotizador/herramientas';
import { Cabecera, Ficha, MARGEN_ANGOSTO as MARGEN, Membrete, Pie, Recuadro, s, Tabla, Text, type Columna } from '@/components/pdf/base';
import { cantidadLegible } from '@/lib/cotizador/calculo';
import { fechaLarga } from '@/lib/informeServicioDoc';
import { fechaLocal } from '@/utils';

export default function ListadoMaterialesPDF({ materiales, folio, titulo, empresa, contacto }: {
  materiales: MaterialPedido[];
  /** «IV-0012»: la referencia para que el proveedor responda. */
  folio: string;
  titulo?: string | null;
  empresa: EmpresaInfo;
  /** A quién se le responde (quien cotiza). */
  contacto?: { nombre: string; email?: string | null; telefono?: string | null } | null;
}) {
  const conCodigo = materiales.some(m => m.codigo);
  const columnas: Columna[] = [{ titulo: 'N°', ancho: 26, alinea: 'center' }, ...(conCodigo ? [{ titulo: 'Código', ancho: 66 }] : []), { titulo: 'Descripción' },
    { titulo: 'Cantidad', ancho: 52, alinea: 'right' }, { titulo: 'Unidad', ancho: 46, alinea: 'center' }, { titulo: 'Precio unitario', ancho: 70, alinea: 'right' }, { titulo: 'Total', ancho: 70, alinea: 'right' }];
  return (
    <Document title={`Solicitud de precios ${folio}`} author={empresa.nombre} language="es-CL">
      <Page size="A4" style={[s.hoja, { paddingHorizontal: MARGEN }]}>
        <Cabecera desde={2} empresa={empresa} texto={`Solicitud de precios  ·  ${folio}`} margen={MARGEN} />
        <Pie empresa={empresa} margen={MARGEN} />
        <Membrete empresa={empresa} rotulo={`DOCUMENTO COMERCIAL  ·  ${folio}`} tipo="SOLICITUD DE PRECIOS" />
        <Ficha
          datos={[['Referencia', `${folio}${titulo ? ` · ${titulo}` : ''}`], ['Fecha', fechaLarga(fechaLocal())], ['Solicita', `${empresa.nombre}${empresa.rut ? ` — RUT ${empresa.rut}` : ''}`]]}
          derecha={[['Responder a', contacto?.nombre || empresa.nombre], ['Correo', contacto?.email || empresa.email || ''], ['Teléfono', contacto?.telefono || empresa.telefono || '']]} />
        <Text style={s.p}>Agradeceremos cotizar los siguientes materiales, completando el precio de cada uno.</Text>
        <Tabla compacta repetir columnas={columnas}
          filas={materiales.map((m, i) => [String(i + 1), ...(conCodigo ? [m.codigo || ''] : []), m.descripcion, cantidadLegible(m.cantidad), m.unidad, '', ''])} />
        <Recuadro tono="gris" titulo="FAVOR INDICAR EN SU RESPUESTA">
          {['Precio unitario neto y total por ítem (o el equivalente que proponga)', 'Disponibilidad de stock y plazo de entrega', 'Validez de la oferta y condiciones de pago', `La referencia ${folio}`]
            .map(x => <Text key={x} style={{ fontSize: 8.6, marginBottom: 3 }}>•  {x}</Text>)}
        </Recuadro>
      </Page>
    </Document>
  );
}
