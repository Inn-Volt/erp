'use client';

/**
 * «Generar informe»: redacta por lotes los puntos nuevos o cambiados y después el resumen y la
 * conclusión. Cada lote queda guardado al llegar: si algo falla a mitad de camino no se pierde lo
 * hecho, y al volver a tocar solo se pide lo que falta. El cupo gratis de la IA es por minuto, así
 * que si está ocupada se espera y se reintenta.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { iaInforme } from '@/services/informesServicio';
import { esSinRed, type InformeAbierto } from '@/hooks/useInformeServicio';
import { conRedaccion, enLotes, fuentePunto, porRedactar, puntoEnLinea, puntoParaIA, puntoVacio, tipoInforme } from '@/lib/informeServicio';

const ESPERAS = [12_000, 25_000];
const esperar = (ms: number) => new Promise(r => setTimeout(r, ms));
class Cancelado extends Error {}

export interface Avance { texto: string; hechos: number; total: number }

export function useRedactarInforme(inf: Pick<InformeAbierto, 'ultimo' | 'cambiar'>) {
  const { ultimo, cambiar } = inf;
  const [avance, setAvance] = useState<Avance | null>(null);
  const [error, setError] = useState('');
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  /** `cierre`: si además se (re)escriben el resumen y la conclusión. */
  const redactar = useCallback(async (ids: string[], cierre: boolean) => {
    const lotes = enLotes(ids);
    const total = lotes.length + (cierre ? 1 : 0);
    let hechos = 0;
    const decir = (texto: string) => setAvance({ texto, hechos, total });
    const pedir = async <T,>(texto: string, f: () => Promise<T>): Promise<T> => {
      for (let intento = 0; ; intento++) {
        if (!vivo.current) throw new Cancelado();
        decir(texto);
        try { return await f(); }
        catch (e) {
          if (esSinRed(e) || intento >= ESPERAS.length) throw e;
          decir('La IA está ocupada: sigo en unos segundos…');
          await esperar(ESPERAS[intento]);
        }
      }
    };
    setError('');
    try {
      let sinRespuesta = 0;
      for (const lote of lotes) {
        const x = ultimo()!;
        const puntos = lote.map(id => x.puntos.find(p => p.id === id)).filter(p => !!p);
        if (puntos.length) {
          const r = await pedir(`Redactando ${Math.min(hechos * lotes[0].length + lote.length, ids.length)} de ${ids.length}…`,
            () => iaInforme.puntos({ tipo: x.tipo, servicios: x.servicios, motivo: x.motivo || '', puntos: puntos.map(puntoParaIA) }));
          sinRespuesta += r.filter(q => !q).length;
          cambiar(y => ({ puntos: y.puntos.map(p => {
            const i = puntos.findIndex(q => q.id === p.id);
            return i >= 0 && r[i] ? conRedaccion(p, r[i]!, fuentePunto(puntos[i])) : p;
          }) }));
        }
        hechos++;
      }
      if (cierre) {
        const x = ultimo()!;
        const def = tipoInforme(x.tipo);
        const r = await pedir('Escribiendo los antecedentes y el cierre…', () => iaInforme.cierre({
          tipo: x.tipo, servicios: x.servicios, motivo: x.motivo || '', titulo: x.titulo, resultado: x.resultado || '', notas: x.notas_cierre || '',
          materiales: x.materiales.filter(m => m.descripcion.trim()).map(m => [m.descripcion, m.cantidad].filter(Boolean).join(' × ')).join('; '),
          puntos: x.puntos.filter(p => !puntoVacio(p)).map((p, i) => puntoEnLinea(p, i + 1, def)),
        }));
        cambiar(y => ({ titulo: y.titulo.trim() || r.titulo, subtitulo: y.subtitulo?.trim() || r.subtitulo, instalacion: y.instalacion?.trim() || r.instalacion, resumen: r.resumen, conclusion: r.conclusion, proximos_pasos: r.proximos_pasos }));
      }
      if (sinRespuesta) setError(`${sinRespuesta === 1 ? 'Un punto quedó' : `${sinRespuesta} puntos quedaron`} con tu nota tal cual. Toca «Actualizar» para reintentar.`);
    } catch (e) {
      if (e instanceof Cancelado) return;
      setError(esSinRed(e) ? 'No hay conexión. Todo lo anotado está guardado: genera el informe cuando tengas señal.'
        : `La IA no respondió ahora. Lo que alcanzó a redactar quedó guardado; inténtalo en un minuto o escribe tú lo que falta. ${e instanceof Error ? e.message : ''}`);
    } finally { if (vivo.current) setAvance(null); }
  }, [ultimo, cambiar]);

  const pendientes = (ultimo()?.puntos || []).filter(porRedactar).map(p => p.id);
  return { avance, error, redactar, pendientes };
}
