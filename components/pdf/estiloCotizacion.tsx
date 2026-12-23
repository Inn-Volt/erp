/**
 * El estilo de lo que se le ofrece a un cliente (la cotización y la propuesta de visita técnica): la
 * paleta, las medidas y las piezas que llevan los dos documentos.
 */

import React from 'react';
import { StyleSheet, View } from '@react-pdf/renderer';
import { Text } from '@/components/pdf/base';
import type { EmpresaInfo } from '@/types';

// Paleta del kit de marca InnVolt: tinta, amarillo, gris y crema.
export const INK = '#1a1813', DARK = '#1a1813', SPARK = '#f6c21c', WHITE = '#ffffff', MUTED = '#5f5b50', FAINT = '#8a8578', LINE = '#e3dfd4', TINT = '#f6f4ee';

export const s = StyleSheet.create({
  page: { backgroundColor: WHITE, color: INK, fontFamily: 'Helvetica', fontSize: 8.5, paddingTop: 26, paddingBottom: 46, paddingHorizontal: 32 },
  barra: { position: 'absolute', top: 0, left: 0, right: 0, height: 4, flexDirection: 'row' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  logo: { width: 235, objectFit: 'contain' },
  /* Quién cotiza y para quién: dos fichas iguales, lado a lado, con los datos en el mismo orden. */
  fichas: { flexDirection: 'row', marginBottom: 12 },
  ficha: { flex: 1, backgroundColor: TINT, borderRadius: 6, borderTopWidth: 3, padding: '8 12 6' },
  fichaNombre: { fontSize: 11, fontFamily: 'Helvetica-Bold', lineHeight: 1.2, marginBottom: 4 },
  fichaFila: { flexDirection: 'row', marginBottom: 1.6 },
  fichaK: { width: 58, fontSize: 8.2, lineHeight: 1.2, color: MUTED },
  fichaV: { flex: 1, fontSize: 8.2, lineHeight: 1.2 },
  folio: { backgroundColor: DARK, borderRadius: 6, padding: '10 16', minWidth: 160, alignItems: 'center' },
  folioLbl: { fontSize: 7, fontFamily: 'Helvetica-Bold', color: SPARK, letterSpacing: 2.5, marginBottom: 3 },
  folioNum: { fontSize: 20, fontFamily: 'Helvetica-Bold', color: WHITE },
  folioSub: { fontSize: 7.5, color: '#cfcfcf', marginTop: 2 },
  rotulo: { fontSize: 7, fontFamily: 'Helvetica-Bold', letterSpacing: 2, color: INK, marginBottom: 6 },
  card: { backgroundColor: TINT, borderRadius: 6, padding: '9 12', borderLeftWidth: 3, borderLeftColor: SPARK, marginBottom: 12 },
  fila: { flexDirection: 'row', marginBottom: 2 },
  k: { width: 78, fontSize: 7.5, color: FAINT },
  v: { flex: 1, fontSize: 8 },
  titulo: { fontSize: 13, fontFamily: 'Helvetica-Bold', marginBottom: 10, lineHeight: 1.3 },
  texto: { fontSize: 8.3, color: '#333', lineHeight: 1.55 },
  seccionTitulo: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', marginTop: 10, marginBottom: 4 },
  bloqueTitulo: { fontSize: 11, fontFamily: 'Helvetica-Bold', letterSpacing: 1.5, marginBottom: 10, paddingBottom: 5, borderBottomWidth: 2, borderBottomColor: SPARK },
  resRow: { flexDirection: 'row', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: LINE },
  resNum: { width: 18, fontSize: 8, color: MUTED },
  resNom: { flex: 1, fontSize: 8.5, paddingRight: 8 },
  resVal: { width: 96, textAlign: 'right', fontSize: 8.5, fontFamily: 'Helvetica-Bold' },
  inv: { flexDirection: 'row', borderRadius: 6, overflow: 'hidden', marginTop: 14, marginBottom: 12 },
  invIzq: { flex: 1, backgroundColor: DARK, padding: '12 16' },
  invLbl: { fontSize: 7, fontFamily: 'Helvetica-Bold', color: SPARK, letterSpacing: 2.5, marginBottom: 4 },
  invTotal: { fontSize: 20, fontFamily: 'Helvetica-Bold', color: WHITE },
  invSub: { fontSize: 7.5, color: '#cfcfcf', marginTop: 3 },
  invDer: { width: 200, backgroundColor: TINT, padding: '10 14', justifyContent: 'center' },
  invK: { fontSize: 6.5, color: FAINT, textTransform: 'uppercase', letterSpacing: 0.5 },
  invV: { fontSize: 8.5, fontFamily: 'Helvetica-Bold', marginBottom: 5 },
  importante: { borderWidth: 1, borderColor: LINE, borderRadius: 6, padding: '9 12', marginTop: 4 },
  thRow: { flexDirection: 'row', backgroundColor: DARK, padding: '5 8', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  th: { fontSize: 6.5, fontFamily: 'Helvetica-Bold', color: WHITE, letterSpacing: 0.6 },
  tr: { flexDirection: 'row', padding: '5 8', borderBottomWidth: 1, borderBottomColor: LINE, alignItems: 'flex-start' },
  td: { fontSize: 8 },
  partidaCab: { flexDirection: 'row', backgroundColor: TINT, padding: '6 8', marginTop: 8, borderLeftWidth: 3, borderLeftColor: SPARK },
  totales: { alignSelf: 'flex-end', width: 250, marginTop: 12, borderWidth: 1, borderColor: LINE, borderRadius: 6, overflow: 'hidden' },
  totRow: { flexDirection: 'row', justifyContent: 'space-between', padding: '5 10', borderBottomWidth: 1, borderBottomColor: LINE },
  totFinal: { flexDirection: 'row', justifyContent: 'space-between', padding: '8 10', backgroundColor: DARK },
  firmas: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 22 },
  firmaCol: { width: 220, alignItems: 'center' },
  firmaImg: { height: 52, width: 170, objectFit: 'contain' },
  firmaLinea: { width: '100%', borderTopWidth: 1, borderTopColor: INK, marginBottom: 4 },
  pie: { position: 'absolute', bottom: 18, left: 32, right: 32, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: FAINT },
  marca: { position: 'absolute', top: 330, left: 40, right: 40, textAlign: 'center', fontSize: 92, fontFamily: 'Helvetica-Bold', color: '#000', opacity: 0.06, transform: 'rotate(-35deg)' },
  fotos: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  fotoBox: { width: '48.5%', marginBottom: 12 },
  foto: { width: '100%', height: 185, objectFit: 'cover', borderRadius: 4 },
});

/** El amarillo de InnVolt o el color elegido en Ajustes → Diseño del PDF. */
export const acentoDe = (color?: string) => (/^#[0-9a-f]{6}$/i.test(color || '') ? color! : SPARK);

/** La franja de arriba de cada hoja. */
export const Barra = ({ acento }: { acento: string }) => (
  <View style={s.barra} fixed><View style={{ flex: 1, backgroundColor: INK }} /><View style={{ width: 80, backgroundColor: acento }} /></View>
);

/** Una de las dos fichas de la primera hoja: rótulo, nombre y sus datos (lo vacío no sale). */
export const Ficha = ({ rotulo, nombre, color, filas, estilo }: {
  rotulo: string; nombre: string; color: string; filas: [string, string | null | undefined | false][]; estilo?: { marginRight: number };
}) => (
  <View style={[s.ficha, { borderTopColor: color }, estilo || {}]}>
    <Text style={s.rotulo}>{rotulo}</Text>
    <Text style={s.fichaNombre}>{nombre}</Text>
    {filas.filter(f => f[1]).map(([k, v]) => (
      <View key={k} style={s.fichaFila}><Text style={s.fichaK}>{k}</Text><Text style={s.fichaV}>{v}</Text></View>
    ))}
  </View>
);

export const conCuenta = (e: EmpresaInfo) => !!(e.banco || e.cuenta_bancaria);
/** La cuenta de la empresa para pagar por transferencia. */
export const Transferencia = ({ empresa, acento }: { empresa: EmpresaInfo; acento: string }) => (
  <View style={[s.card, { borderLeftColor: acento, flex: 1 }]}>
    <Text style={s.rotulo}>DATOS PARA TRANSFERENCIA</Text>
    <View style={s.fila}><Text style={s.k}>Titular</Text><Text style={s.v}>{empresa.nombre}</Text></View>
    {empresa.rut ? <View style={s.fila}><Text style={s.k}>RUT</Text><Text style={s.v}>{empresa.rut}</Text></View> : null}
    {empresa.banco ? <View style={s.fila}><Text style={s.k}>Banco</Text><Text style={s.v}>{empresa.banco}</Text></View> : null}
    {empresa.tipo_cuenta ? <View style={s.fila}><Text style={s.k}>Tipo</Text><Text style={s.v}>{empresa.tipo_cuenta}</Text></View> : null}
    {empresa.cuenta_bancaria ? <View style={s.fila}><Text style={s.k}>N° de cuenta</Text><Text style={s.v}>{empresa.cuenta_bancaria}</Text></View> : null}
    {empresa.email ? <View style={s.fila}><Text style={s.k}>Correo</Text><Text style={s.v}>{empresa.email}</Text></View> : null}
  </View>
);
