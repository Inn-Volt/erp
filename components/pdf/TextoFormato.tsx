/** El texto con formato (lib/textoFormato) en los PDF: la cotización, sus aclaraciones y los informes. */

import React from 'react';
import { View } from '@react-pdf/renderer';
import { aDoc, esLista, esTituloDeAntes, type Lista, type NodoTexto } from '@/lib/textoFormato';
import { GRIS, NEGRITA, Text, TINTA } from '@/components/pdf/base';

export const TEXTO = { fontSize: 8.6, lineHeight: 1.5, color: '#333333' };

/** Texto con formato (lib/textoFormato): negrita, cursiva, subrayado, tachado, títulos y listas. */
export default function TextoFormato({ texto, estilo = TEXTO, antes, despues }: {
  texto?: string | null; estilo?: typeof TEXTO;
  /** Título del bloque: va pegado al primer párrafo (no queda solo al pie de una hoja). */
  antes?: React.ReactNode;
  /** Lo que sigue al texto (el cierre con las firmas): va pegado a sus dos últimos párrafos. */
  despues?: React.ReactNode;
}) {
  if (!(texto || '').trim()) return null;
  const linea = (nodos: NodoTexto[] | undefined) => (nodos || []).map((n, i) => {
    const ms = (n.marks || []).map(m => m.type);
    const negrita = ms.includes('bold');
    const cursiva = ms.includes('italic');
    const deco = [ms.includes('underline') ? 'underline' : '', ms.includes('strike') ? 'line-through' : ''].filter(Boolean).join(' ');
    const fuente = negrita && cursiva ? 'Helvetica-BoldOblique' : negrita ? 'Helvetica-Bold' : cursiva ? 'Helvetica-Oblique' : undefined;
    return <Text key={i} style={{ ...(fuente ? { fontFamily: fuente } : {}), ...(deco ? { textDecoration: deco as 'underline' } : {}) }}>{n.text}</Text>;
  });
  const lista = (l: Lista, nivel: number, k: number): React.ReactNode => {
    let n = l.attrs?.start ?? 1;
    return (
      <View key={k} style={{ marginLeft: nivel ? 12 : 0 }}>
        {(l.content || []).map((it, j) => {
          const marca = l.type === 'orderedList' ? `${n++}.` : nivel % 2 ? '–' : '•';
          return (
            <View key={j} style={{ flexDirection: 'row', marginBottom: 1.5 }}>
              <Text style={[estilo, { width: 13, color: GRIS }]}>{marca}</Text>
              <View style={{ flex: 1 }}>
                {(it.content || []).map((b, i) => (esLista(b) ? lista(b, nivel + 1, i)
                  : <Text key={i} style={estilo}>{linea((b as { content?: NodoTexto[] }).content)}</Text>))}
              </View>
            </View>
          );
        })}
      </View>
    );
  };
  const tam = estilo.fontSize;
  const bloques = aDoc(texto).content;
  const bloque = (b: (typeof bloques)[number], i: number): React.ReactNode => {
    if (b.type === 'heading') {
      return <Text key={i} style={[estilo, { fontFamily: NEGRITA, fontSize: b.attrs.level === 1 ? tam + 2.5 : tam + 1, color: TINTA, marginTop: i ? 6 : 0, marginBottom: 2 }]}>{linea(b.content)}</Text>;
    }
    if (esLista(b)) return lista(b, 0, i);
    if (!(b.content || []).length) return <View key={i} style={{ height: 5 }} />;
    // «1) Cobertura»: un título de las aclaraciones de antes, en negrita.
    if (esTituloDeAntes(b)) return <Text key={i} style={[estilo, { fontFamily: NEGRITA, marginTop: i ? 5 : 0 }]}>{b.content[0].text.trim()}</Text>;
    return <Text key={i} style={estilo}>{linea(b.content)}</Text>;
  };
  const esTitulo = (b: (typeof bloques)[number] | undefined) => !!b && (b.type === 'heading' || (!esLista(b) && esTituloDeAntes(b)));
  const largo = (b: unknown) => JSON.stringify(b).length;
  const out: React.ReactNode[] = [];
  for (let i = 0; i < bloques.length; i++) {
    const b = bloques[i], sig = bloques[i + 1];
    // Un título no queda solo al pie de una hoja: va pegado a lo que sigue (si no es muy largo).
    if (esTitulo(b) && sig && !esTitulo(sig) && largo(sig) < 2500) {
      out.push(<View key={`t${i}`} wrap={false}>{bloque(b, i)}{bloque(sig, i + 1)}</View>);
      i++;
    } else out.push(bloque(b, i));
  }
  if (antes) out[0] = <View key="antes" wrap={false}>{antes}{out[0]}</View>;
  if (despues) {
    const cola = out.splice(Math.max(0, out.length - 2));
    out.push(<View key="despues" wrap={false}>{cola}{despues}</View>);
  }
  return <View>{out}</View>;
}

/**
 * Alto aproximado (en puntos) de un texto con formato a ese tamaño de letra y en ese ancho. Es una cota hacia arriba: medido en el PDF, el texto promedia 0,445 em por letra; se usa 0,48.
 */
export function altoTexto(texto: string | null | undefined, tam: number, interlinea: number, ancho: number): number {
  if (!(texto || '').trim()) return 0;
  const linea = tam * interlinea;
  const filas = (t: string, w: number) => Math.max(1, Math.ceil(t.length / Math.max(20, Math.floor(w / (tam * 0.48)))));
  const plano = (b: unknown) => ((b as { content?: { text?: string }[] }).content || []).map(n => n.text || '').join('');
  const lista = (l: Lista, w: number): number => (l.content || []).reduce((suma, it) => suma + 1.5 + (it.content || [])
    .reduce((a, b) => a + (esLista(b) ? lista(b, w - 12) : filas(plano(b), w - 13) * linea), 0), 0);
  let alto = 0;
  aDoc(texto).content.forEach((b, i) => {
    if (b.type === 'heading') alto += (tam + 2.5) * interlinea + (i ? 6 : 0) + 2;
    else if (esLista(b)) alto += lista(b, ancho);
    else if (!(b.content || []).length) alto += 5;
    else alto += filas(plano(b), ancho) * linea + (esTituloDeAntes(b) && i ? 5 : 0);
  });
  return alto;
}
