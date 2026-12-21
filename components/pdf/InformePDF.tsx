/** Informe técnico de una OT (traído de TecApp): trabajos, verificaciones, materiales, fotos y firma. */

import { Document, Page } from '@react-pdf/renderer';
import type { EmpresaInfo } from '@/types';
import { Cabecera, Ficha, Firmas, Fotos, MARGEN, Membrete, Parrafos, Pie, s, Tabla, Titulo, Verificaciones } from '@/components/pdf/base';
import { fechaLarga } from '@/lib/informeServicioDoc';
import { formatDate } from '@/utils';

export interface InformePDFProps {
  empresa: EmpresaInfo;
  folioOT: string;
  folioInforme: string;
  fecha: string;
  cliente: { nombre: string; rut?: string | null; direccion?: string | null };
  tituloOT: string;
  tecnico: string;
  resultado: string;
  trabajos: string;
  fallaObservada?: string | null;
  pendiente?: string | null;
  /** Internas: no van en el PDF del cliente (se aceptan para no romper llamadas de antes). */
  observaciones?: string | null;
  checklist: { texto: string; ok: boolean }[];
  materiales: { descripcion: string; cantidad: number; unidad: string; serie?: string | null }[];
  fotos: { url: string; caption: string }[];
  recibidoPor?: string | null;
  recibidoRut?: string | null;
  firmaUrl?: string | null;
  firmadoAt?: string | null;
}

export default function InformePDF(p: InformePDFProps) {
  let n = 0;
  const seccion = (nombre: string, debajo?: number) => <Titulo style={n ? { marginTop: 14 } : {}} {...(debajo ? { minPresenceAhead: debajo } : {})}>{`${++n}.  ${nombre}`}</Titulo>;
  return (
    <Document title={`Informe ${p.folioInforme} — ${p.folioOT}`} author={p.empresa.nombre} language="es-CL">
      <Page size="A4" style={[s.hoja, { paddingHorizontal: MARGEN }]}>
        <Cabecera desde={2} empresa={p.empresa} texto={`Informe técnico ${p.folioInforme}  ·  ${p.folioOT}  ·  ${p.cliente.nombre}`} />
        <Pie empresa={p.empresa} />
        <Membrete empresa={p.empresa} rotulo={`DOCUMENTO TÉCNICO  ·  ${p.folioInforme}`} tipo="INFORME TÉCNICO" />
        <Ficha datos={[
          ['Cliente', `${p.cliente.nombre}${p.cliente.rut ? ` — RUT ${p.cliente.rut}` : ''}`],
          ['Ubicación', p.cliente.direccion || ''],
          ['Orden de trabajo', `${p.folioOT} · ${p.tituloOT}`],
          ['Fecha', fechaLarga(p.fecha.slice(0, 10))],
          ['Técnico', p.tecnico],
          ['Resultado', p.resultado],
        ]} />
        {p.fallaObservada ? <>{seccion('Falla observada')}<Parrafos texto={p.fallaObservada} /></> : null}
        {seccion('Trabajos realizados')}<Parrafos texto={p.trabajos || '—'} />
        {p.pendiente ? <>{seccion('Pendiente')}<Parrafos texto={p.pendiente} /></> : null}
        {p.checklist.length > 0 && <>{seccion('Verificaciones')}<Verificaciones lista={p.checklist} /></>}
        {p.materiales.length > 0 && <>{seccion('Materiales utilizados')}
          <Tabla columnas={[{ titulo: 'Material' }, { titulo: 'Cantidad', ancho: 90, alinea: 'center' }]}
            filas={p.materiales.map(m => [`${m.descripcion}${m.serie ? ` · N° de serie ${m.serie}` : ''}`, `${m.cantidad} ${m.unidad}`])} /></>}
        {p.fotos.length > 0 && <>{seccion('Registro fotográfico', 200)}<Fotos fotos={p.fotos.map(f => ({ src: f.url, caption: f.caption }))} /></>}
        <Firmas de={[
          { nombre: p.tecnico, detalle: [`Técnico — ${p.empresa.nombre}`] },
          { nombre: p.recibidoPor || 'Recepción del cliente', firma: p.firmaUrl, detalle: p.firmadoAt ? [[p.recibidoRut && `RUT ${p.recibidoRut}`, formatDate(p.firmadoAt)].filter(Boolean).join('  ·  '), 'Recepción del cliente'] : ['Nombre, RUT y fecha'] },
        ]} />
      </Page>
    </Document>
  );
}
