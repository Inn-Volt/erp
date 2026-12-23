/* eslint-disable jsx-a11y/alt-text -- <Image> de @react-pdf no admite alt */
/**
 * La propuesta de visita técnica, en el estilo de la cotización pero sin N° ni cliente: quién la emite,
 * cómo es la visita, cuánto vale, qué incluye, sus condiciones y cómo agendarla. Con textos de largo
 * normal cabe en una hoja; cada bloque va entero.
 */

import { Document, Image, Page, View } from '@react-pdf/renderer';
import { Text } from '@/components/pdf/base';
import TextoFormato from '@/components/pdf/TextoFormato';
import { acentoDe, Barra, conCuenta, Ficha, INK, MUTED, s, Transferencia, WHITE } from '@/components/pdf/estiloCotizacion';
import type { DisenoPDF } from '@/components/pdf/CotizacionPDF';
import { IVA } from '@/lib/cotizador/tipos';
import { logoDocumento } from '@/lib/logoMarca';
import { pesos } from '@/lib/pesos';
import { lineasDe, montosVisita, type PropuestaVisita } from '@/lib/propuestaVisita';
import { formatDate, sumarDias } from '@/utils';
import type { EmpresaInfo } from '@/types';

const COLUMNA = { width: 84, textAlign: 'right' } as const;
/** Algo más grande que en la cotización: sobra espacio y se lee en el teléfono. */
const TEXTO = { ...s.texto, fontSize: 9.2 };

export default function PropuestaVisitaPDF({ propuesta: p, empresa, diseno, fecha }: {
  propuesta: PropuestaVisita; empresa: EmpresaInfo; diseno?: DisenoPDF | null;
  /** AAAA-MM-DD en que se manda: de ahí corre la validez. */
  fecha: string;
}) {
  const acento = acentoDe(diseno?.color);
  const logo = logoDocumento(empresa, { absoluto: true });
  const vence = p.dias_validez > 0 ? formatDate(sumarDias(fecha, p.dias_validez)) : null;
  const web = empresa.website?.replace(/^https?:\/\//, '');
  const contactos = [empresa.telefono && `al WhatsApp ${empresa.telefono}`, empresa.email && `a ${empresa.email}`].filter(Boolean).join(' o ');
  const conBanco = diseno?.mostrar_banco !== false && conCuenta(empresa) && p.valores.some(v => v.neto);
  const [unico] = p.valores.length === 1 ? p.valores : [];
  const enPesos = (v: number) => (v ? pesos(v) : 'Sin costo');

  const lista = (titulo: string, texto: string, primera: boolean) => {
    const lineas = lineasDe(texto);
    return lineas.length > 0 && (
      <View style={{ flex: 1, ...(primera ? { marginRight: 18 } : {}) }}>
        <Text style={s.rotulo}>{titulo}</Text>
        <TextoFormato estilo={TEXTO} texto={lineas.map(x => `- ${x}`).join('\n')} />
      </View>
    );
  };

  const ValorUnico = () => {
    const m = montosVisita(unico.neto || 0);
    return (
      <View style={[s.inv, { marginTop: 0 }]} wrap={false}>
        <View style={s.invIzq}>
          <Text style={[s.invLbl, { color: acento }]}>VALOR DE LA VISITA</Text>
          <Text style={s.invTotal}>{enPesos(m.total)}</Text>
          {m.total > 0 && <Text style={s.invSub}>IVA incluido</Text>}
        </View>
        <View style={s.invDer}>
          <Text style={s.invV}>{unico.nombre}</Text>
          {unico.detalle ? <Text style={{ fontSize: 7.8, lineHeight: 1.35, color: MUTED, marginBottom: 5 }}>{unico.detalle}</Text> : null}
          {m.total > 0 && <Text style={{ fontSize: 7.8 }}>Neto {pesos(m.neto)} + IVA {pesos(m.iva)}</Text>}
        </View>
      </View>
    );
  };

  const TablaValores = () => (
    <View style={{ marginBottom: 12 }}>
      <View style={s.thRow} minPresenceAhead={30}>
        <Text style={[s.th, { flex: 1 }]}>SERVICIO</Text>
        <Text style={[s.th, COLUMNA]}>VALOR NETO</Text><Text style={[s.th, COLUMNA]}>IVA {IVA} %</Text><Text style={[s.th, COLUMNA]}>TOTAL</Text>
      </View>
      {p.valores.map(v => {
        const m = montosVisita(v.neto || 0);
        return (
          <View key={v.id} style={s.tr} wrap={false}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[s.td, { fontFamily: 'Helvetica-Bold' }]}>{v.nombre}</Text>
              {v.detalle ? <Text style={{ fontSize: 7.5, lineHeight: 1.4, color: MUTED, marginTop: 1 }}>{v.detalle}</Text> : null}
            </View>
            <Text style={[s.td, COLUMNA]}>{m.total ? pesos(m.neto) : ''}</Text>
            <Text style={[s.td, COLUMNA]}>{m.total ? pesos(m.iva) : ''}</Text>
            <Text style={[s.td, COLUMNA, { fontFamily: 'Helvetica-Bold' }]}>{enPesos(m.total)}</Text>
          </View>
        );
      })}
    </View>
  );

  return (
    <Document title={p.titulo} author={empresa.nombre}>
      <Page size="A4" style={s.page}>
        <Barra acento={acento} />
        <View style={s.header}>
          {logo ? <Image src={logo} style={s.logo} /> : <Text style={{ flex: 1, fontSize: 22, fontFamily: 'Helvetica-Bold', paddingRight: 24 }}>{empresa.nombre.toUpperCase()}</Text>}
          <View style={s.folio}>
            <Text style={[s.folioLbl, { color: acento }]}>PROPUESTA</Text>
            <Text style={{ fontSize: 15, fontFamily: 'Helvetica-Bold', color: WHITE }}>Visita técnica</Text>
            <Text style={[s.folioSub, { marginTop: 4 }]}>Emitida {formatDate(fecha)}</Text>
            {vence && <Text style={[s.folioSub, { color: acento }]}>Válida hasta {vence}</Text>}
          </View>
        </View>

        <View style={s.fichas}>
          <Ficha rotulo="EMITIDA POR" nombre={empresa.nombre} color={INK} estilo={{ marginRight: 12 }} filas={[
            ['RUT', empresa.rut], ['Giro', empresa.giro], ['Teléfono', empresa.telefono], ['Correo', empresa.email], ['Web', web], ['Dirección', empresa.direccion],
          ]} />
          <Ficha rotulo="LA VISITA" nombre={p.titulo} color={acento} filas={[
            ['Dónde', p.lugar], ['Duración', p.duracion], ['Horario', p.horario], ['Recibes', p.entrega],
          ]} />
        </View>

        {p.introduccion ? <View style={{ marginTop: 4, marginBottom: 14 }}><TextoFormato estilo={TEXTO} texto={p.introduccion} /></View> : null}

        {unico ? <ValorUnico /> : <TablaValores />}
        {p.se_descuenta && p.valores.some(v => v.neto) && (
          <View style={[s.card, { borderLeftColor: acento }]} wrap={false}>
            <Text style={{ fontSize: 9, fontFamily: 'Helvetica-Bold' }}>Si contratas el trabajo, te descontamos el valor de la visita.</Text>
          </View>
        )}

        <View style={{ flexDirection: 'row', marginTop: 6, marginBottom: 18 }}>
          {lista('QUÉ INCLUYE', p.incluye, true)}
          {lista('CONDICIONES', p.condiciones, false)}
        </View>

        <View style={{ flexDirection: 'row' }} wrap={false}>
          <View style={[s.card, { borderLeftColor: acento, flex: 1, ...(conBanco ? { marginRight: 12 } : {}) }]}>
            <Text style={s.rotulo}>CÓMO AGENDAR</Text>
            <Text style={[s.texto, { fontSize: 8.6 }]}>
              Responde este mensaje{contactos ? ` o escribe ${contactos}` : ''} con la dirección, lo que necesitas y el horario que te acomoda.
            </Text>
          </View>
          {conBanco && <Transferencia empresa={empresa} acento={acento} />}
        </View>

        <View style={s.pie} fixed>
          <Text>{empresa.nombre} · Propuesta de visita técnica</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
