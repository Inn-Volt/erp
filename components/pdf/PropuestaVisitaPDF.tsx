/* eslint-disable jsx-a11y/alt-text -- <Image> de @react-pdf no admite alt */
/**
 * La propuesta de visita técnica, en el estilo de la cotización pero sin N° ni cliente: quién la emite,
 * cómo es la visita, cuánto vale, qué incluye y qué no, y sus condiciones, en la primera hoja; las
 * aclaraciones y garantías, cómo aceptarla y las firmas, en la segunda. Sin aclaraciones cabe en una sola:
 * las firmas salen recién cuando el cliente la firma en línea.
 * Cuando el cliente se registra desde el enlace, lleva sus datos en «Preparada para», como la cotización;
 * y cuando la firma, lo que eligió, los datos de su visita y su firma.
 */

import { Document, Image, Page, View } from '@react-pdf/renderer';
import { Text } from '@/components/pdf/base';
import TextoFormato from '@/components/pdf/TextoFormato';
import {
  acentoDe, Barra, conCuenta, Ficha, filasEmisor, Firmas, INK, letraDelCierre, LETRA_ACLARACIONES, MUTED, s, Transferencia, WHITE,
} from '@/components/pdf/estiloCotizacion';
import type { DisenoPDF } from '@/components/pdf/CotizacionPDF';
import { textoImportante } from '@/lib/empresa';
import { formatMonto } from '@/lib/cotizador/calculo';
import { IVA } from '@/lib/cotizador/tipos';
import { logoDocumento } from '@/lib/logoMarca';
import { equivalenteVisita, lineasDe, montosVisita, totalVisita, venceVisita, type DatosRegistro, type PropuestaVisita, type UfDelDia, type ValorVisita } from '@/lib/propuestaVisita';
import { formatDate } from '@/utils';
import type { EmpresaInfo, Vendedor } from '@/types';

const COLUMNA = { width: 84, textAlign: 'right' } as const;
/** Algo más grande que en la cotización: sobra espacio y se lee en el teléfono. */
const TEXTO = { ...s.texto, fontSize: 8.8 };

export interface PropuestaVisitaPDFProps {
  propuesta: PropuestaVisita; empresa: EmpresaInfo; diseno?: DisenoPDF | null;
  /** Quien la manda y atiende al cliente. */
  vendedor?: Pick<Vendedor, 'nombre' | 'cargo' | 'telefono' | 'email'> | null;
  /** AAAA-MM-DD en que se manda: de ahí corre la validez. */
  fecha: string;
  /** La UF de ese día, para decir cuánto es en pesos. */
  uf?: UfDelDia | null;
  /** Los textos de Ajustes de cotización. Van solo si la propuesta los lleva (con_aclaraciones). */
  importante?: string | null; aclaraciones?: string | null;
  /** Donde se acepta y se firma en línea. */
  enlace?: string | null;
  /** Los datos del cliente, si ya se registró. */
  registro?: DatosRegistro | null;
  /** Qué valor aceptó, con su firma. */
  aceptacion?: { valor_id: string; firma: string; fecha: string } | null;
}

export default function PropuestaVisitaPDF({ propuesta: p, empresa, diseno, vendedor, fecha, uf, importante, aclaraciones: textoAclaraciones, enlace, registro, aceptacion }: PropuestaVisitaPDFProps) {
  const acento = acentoDe(diseno?.color);
  const logo = logoDocumento(empresa, { absoluto: true });
  const vence = venceVisita(p, fecha);
  const valores = aceptacion ? p.valores.filter(v => v.id === aceptacion.valor_id) : p.valores;
  const [unico] = valores.length === 1 ? valores : [];
  const seCobra = valores.some(v => v.neto);
  const fmt = (v: number) => formatMonto(v, p.moneda);
  const aclaraciones = p.con_aclaraciones ? (textoAclaraciones || '').trim() : '';
  const conBanco = diseno?.mostrar_banco !== false && conCuenta(empresa) && seCobra;
  const telefono = vendedor?.telefono || empresa.telefono;
  const contactos = [telefono && `al WhatsApp ${telefono}`, empresa.email && `a ${empresa.email}`].filter(Boolean).join(' o ');

  const lista = (titulo: string, texto: string) => {
    const lineas = lineasDe(texto);
    return lineas.length > 0 && <View key={titulo}><Text style={s.rotulo}>{titulo}</Text><TextoFormato estilo={TEXTO} texto={lineas.map(x => `- ${x}`).join('\n')} /></View>;
  };
  /** Dos bloques lado a lado; si uno está vacío, el otro ocupa todo el ancho. */
  const enColumnas = (...bloques: React.ReactNode[]) => {
    const hay = bloques.filter(Boolean);
    return hay.length > 0 && (
      <View style={{ flexDirection: 'row', marginBottom: 12 }}>
        {hay.map((b, i) => <View key={i} style={{ flex: i ? 1 : 1.12, ...(i < hay.length - 1 ? { marginRight: 14 } : {}) }}>{b}</View>)}
      </View>
    );
  };

  const ValorUnico = ({ v }: { v: ValorVisita }) => {
    const m = montosVisita(v.neto || 0, p.moneda);
    const enPesos = equivalenteVisita(v, p.moneda, uf);
    return (
      <View style={[s.inv, { marginTop: 0 }]} wrap={false}>
        <View style={s.invIzq}>
          <Text style={[s.invLbl, { color: acento }]}>VALOR DE LA VISITA</Text>
          <Text style={s.invTotal}>{totalVisita(v, p.moneda)}</Text>
          {m.total > 0 && <Text style={s.invSub}>IVA incluido ({fmt(m.iva)})</Text>}
          {enPesos && <Text style={s.invSub}>{enPesos}</Text>}
        </View>
        <View style={s.invDer}>
          <Text style={s.invV}>{v.nombre}</Text>
          {v.detalle ? <Text style={{ fontSize: 7.8, lineHeight: 1.35, color: MUTED, marginBottom: 5 }}>{v.detalle}</Text> : null}
          {m.total > 0 && <Text style={{ fontSize: 7.8 }}>Neto {fmt(m.neto)} + IVA {fmt(m.iva)}</Text>}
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
      {valores.map(v => {
        const m = montosVisita(v.neto || 0, p.moneda);
        const nota = [v.detalle, equivalenteVisita(v, p.moneda, uf)].filter(Boolean).join('\n');
        return (
          <View key={v.id} style={s.tr} wrap={false}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[s.td, { fontFamily: 'Helvetica-Bold' }]}>{v.nombre}</Text>
              {nota ? <Text style={{ fontSize: 7.5, lineHeight: 1.4, color: MUTED, marginTop: 1 }}>{nota}</Text> : null}
            </View>
            <Text style={[s.td, COLUMNA]}>{m.total ? fmt(m.neto) : ''}</Text>
            <Text style={[s.td, COLUMNA]}>{m.total ? fmt(m.iva) : ''}</Text>
            <Text style={[s.td, COLUMNA, { fontFamily: 'Helvetica-Bold' }]}>{totalVisita(v, p.moneda)}</Text>
          </View>
        );
      })}
    </View>
  );

  const laVisita = ([['Dónde', p.lugar], ['Duración', p.duracion], ['Horario', p.horario], ['Recibes', p.entrega]] as [string, string][]).filter(([, v]) => v);
  const datosVisita = registro ? ([['Dirección', registro.direccion], ['Necesita', registro.necesita], ['Horario', registro.horario]] as const).filter(([, v]) => v) : [];
  /** Cómo aceptarla (o los datos de la visita ya aceptada), la cuenta y las firmas: siempre juntos. */
  const Cierre = () => (
    <View>
      <View style={{ flexDirection: 'row' }}>
        <View style={[s.card, { borderLeftColor: acento, flex: 1, ...(conBanco ? { marginRight: 12 } : {}) }]}>
          <Text style={s.rotulo}>{aceptacion ? 'DATOS DE LA VISITA' : 'CÓMO ACEPTAR'}</Text>
          {aceptacion
            ? datosVisita.map(([k, v]) => <View key={k} style={s.fila}><Text style={[s.k, { width: 56 }]}>{k}</Text><Text style={s.v}>{v}</Text></View>)
            : <Text style={[s.texto, { fontSize: 7.8 }]}>
                {registro ? 'Ya tenemos tus datos: falta tu firma, que puedes hacer en línea desde tu enlace.' : <>
                  {enlace ? 'Acéptala y fírmala en línea desde el enlace. También puedes responder este mensaje' : 'Responde este mensaje'}{contactos ? ` o ${enlace ? 'escribir' : 'escribe'} ${contactos}` : ''} con la dirección, lo que necesitas y el horario que te acomoda.</>}
              </Text>}
          {enlace && !aceptacion ? <Text style={[s.texto, { fontSize: 7.2, color: MUTED, marginTop: 3 }]}>{enlace}</Text> : null}
        </View>
        {conBanco && <Transferencia empresa={empresa} acento={acento} />}
      </View>
      {(aclaraciones || aceptacion) && <Firmas empresa={empresa} vendedor={vendedor} aceptacion={aceptacion && registro ? { ...registro, ...aceptacion } : null} />}
    </View>
  );
  const letraCierre = letraDelCierre(aclaraciones, 32 + 14 + (conBanco ? 95 : 70) + 95 + (aceptacion && registro ? Math.ceil(registro.necesita.length / 45) * 10 : 0));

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
            {aceptacion ? <Text style={[s.folioSub, { color: acento }]}>Aceptada {formatDate(aceptacion.fecha)}</Text>
              : vence && <Text style={[s.folioSub, { color: acento }]}>Válida hasta {formatDate(vence)}</Text>}
          </View>
        </View>

        <View style={s.fichas}>
          <Ficha rotulo="EMITIDA POR" nombre={empresa.nombre} color={INK} estilo={{ marginRight: 12 }} filas={filasEmisor(empresa, vendedor)} />
          {registro ? (
            <Ficha rotulo="PREPARADA PARA" nombre={registro.empresa || registro.nombre} color={acento} filas={[
              ['RUT', registro.rut], ['Contacto', registro.empresa && registro.nombre], ['Teléfono', registro.telefono], ['Correo', registro.correo], ['Dirección', registro.direccion],
            ]} />
          ) : <Ficha rotulo="LA VISITA" nombre={p.titulo} color={acento} filas={laVisita} />}
        </View>

        {registro && laVisita.length > 0 && (
          <View style={[s.card, { borderLeftColor: acento }]} wrap={false}>
            <Text style={{ fontSize: 9.5, fontFamily: 'Helvetica-Bold', marginBottom: 4 }}>{p.titulo}</Text>
            <View style={{ flexDirection: 'row' }}>
              {laVisita.map(([k, v], i) => (
                <View key={k} style={{ flex: 1, ...(i < laVisita.length - 1 ? { marginRight: 12 } : {}) }}>
                  <Text style={{ fontSize: 7.4, color: MUTED, marginBottom: 1 }}>{k}</Text><Text style={{ fontSize: 8.2, lineHeight: 1.3 }}>{v}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {p.introduccion ? <View style={{ marginTop: 4, marginBottom: 14 }}><TextoFormato estilo={TEXTO} texto={p.introduccion} /></View> : null}

        {unico ? <ValorUnico v={unico} /> : <TablaValores />}
        {p.se_descuenta && seCobra && (
          <View style={[s.card, { borderLeftColor: acento }]} wrap={false}>
            <Text style={{ fontSize: 9, fontFamily: 'Helvetica-Bold' }}>Si contratas el trabajo, te descontamos el valor de la visita.</Text>
          </View>
        )}

        <View style={{ marginTop: 6 }}>
          {enColumnas(lista('QUÉ INCLUYE', p.incluye), lista('NO INCLUYE', p.no_incluye))}
          {enColumnas(lista('CONDICIONES', p.condiciones), seCobra && p.forma_pago && <View><Text style={s.rotulo}>FORMA DE PAGO</Text><TextoFormato estilo={TEXTO} texto={p.forma_pago} /></View>)}
        </View>
        {p.con_aclaraciones && (
          <View style={[s.importante, { marginBottom: 14 }]} wrap={false}>
            <Text style={s.rotulo}>IMPORTANTE</Text>
            <TextoFormato estilo={{ ...s.texto, fontSize: 7.6, color: MUTED }} texto={textoImportante(empresa, importante)} />
          </View>
        )}

        {aclaraciones ? (
          <View break wrap={!letraCierre}>
            <TextoFormato texto={aclaraciones} estilo={{ ...s.texto, ...(letraCierre || LETRA_ACLARACIONES) }}
              antes={<Text style={[s.bloqueTitulo, { borderBottomColor: acento }]}>ACLARACIONES Y GARANTÍAS</Text>}
              despues={<View style={{ marginTop: 14 }}><Cierre /></View>} />
          </View>
        ) : <View wrap={false}><Cierre /></View>}

        <View style={s.pie} fixed>
          <Text>{empresa.nombre} · Propuesta de visita técnica</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
