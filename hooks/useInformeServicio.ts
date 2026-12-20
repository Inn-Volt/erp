'use client';

/**
 * Un informe de servicio abierto para llenarlo en terreno (fase 34).
 *   · Se guarda solo mientras se escribe, y antes queda copiado en el teléfono: si se corta la señal
 *     o el navegador se cierra (pasa al abrir la cámara), al volver está todo.
 *   · Las fotos quedan en el teléfono y suben cuando hay señal (services/colaFotos.ts).
 *   · Los cambios se hacen siempre sobre lo último (`cambiar(x => …)`): la IA, el dictado y las fotos
 *     terminan después de que la persona siguió escribiendo.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { colaFotos } from '@/services/colaFotos';
import { fotosService } from '@/services/fotos';
import { contenidoDe, informesServicio, type ContenidoInforme } from '@/services/informesServicio';
import { carpetaInforme, pathsInforme, type InformeServicio } from '@/lib/informeServicio';
import { errorLegible } from '@/lib/errorLegible';

type Guardado = 'ok' | 'pendiente' | 'guardando' | 'sin_red' | 'error';
type Respaldo = { t: number; contenido: ContenidoInforme };
const ESPERA_GUARDAR = 1200, ESPERA_REINTENTO = 20_000;
/** Diferencia que se le perdona al reloj del teléfono al comparar con el del servidor. */
const RELOJ = 10 * 60_000;

const clave = (id: string) => `innvolt.informe-servicio.${id}`;
const leerRespaldo = (id: string): Respaldo | null => {
  try { return JSON.parse(localStorage.getItem(clave(id)) || 'null') as Respaldo | null; } catch { return null; }
};
const escribirRespaldo = (i: InformeServicio) => {
  try { localStorage.setItem(clave(i.id), JSON.stringify({ t: Date.now(), contenido: contenidoDe(i) } satisfies Respaldo)); } catch { /* sin almacenamiento */ }
};
const borrarRespaldo = (id: string) => { try { localStorage.removeItem(clave(id)); } catch { /* ok */ } };
export const esSinRed = (e: unknown) => !navigator.onLine || /failed to fetch|networkerror|load failed|network/i.test(e instanceof Error ? e.message : String((e as { message?: string })?.message || e));

export type Cambiar = (f: (x: InformeServicio) => Partial<InformeServicio>) => void;

export function useInformeServicio(id: string) {
  const [d, setD] = useState<InformeServicio | null>(null);
  const [carga, setCarga] = useState<'cargando' | 'listo' | 'no_existe' | 'error'>('cargando');
  const [guardado, setGuardado] = useState<Guardado>('ok');
  const [errorGuardar, setErrorGuardar] = useState('');
  const [recuperado, setRecuperado] = useState(false);
  const [fotosPendientes, setFotosPendientes] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});

  const actual = useRef<InformeServicio | null>(null);
  const version = useRef(0), guardada = useRef(0);
  const reloj = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cola = useRef<Promise<boolean>>(Promise.resolve(true));
  const carpeta = carpetaInforme(id);

  const poner = useCallback((x: InformeServicio) => { actual.current = x; setD(x); }, []);
  const subirFotos = useCallback(() => colaFotos.subir(carpeta).then(n => { setFotosPendientes(n); return n; }), [carpeta]);

  /** Guarda lo último en el servidor. `true` si quedó arriba. Los guardados van uno tras otro. */
  const guardar = useCallback((): Promise<boolean> => {
    clearTimeout(reloj.current);
    cola.current = cola.current.then(async () => {
      const x = actual.current, v = version.current;
      if (!x || v === guardada.current) return true;
      setGuardado('guardando');
      try {
        await informesServicio.guardar(x.id, contenidoDe(x));
        guardada.current = v;
        if (version.current === v) { borrarRespaldo(x.id); setGuardado('ok'); }
        return true;
      } catch (e) {
        const m = (e as { message?: string })?.message || '';
        setErrorGuardar(errorLegible(m));
        setGuardado(esSinRed(e) ? 'sin_red' : 'error');
        return false;
      }
    });
    return cola.current;
  }, []);

  const cambiar: Cambiar = useCallback(f => {
    const x = actual.current;
    if (!x || x.estado === 'terminado') return;
    const y = { ...x, ...f(x) };
    version.current++;
    poner(y);
    escribirRespaldo(y);
    setGuardado(g => (g === 'sin_red' ? g : 'pendiente'));
    clearTimeout(reloj.current);
    reloj.current = setTimeout(guardar, ESPERA_GUARDAR);
  }, [guardar, poner]);

  const cargar = useCallback(async () => {
    setCarga('cargando');
    try {
      const x = await informesServicio.leer(id);
      if (!x) { setCarga('no_existe'); return; }
      const r = x.estado === 'borrador' ? leerRespaldo(id) : null;
      if (x.estado === 'terminado') borrarRespaldo(id);
      poner(x);
      setCarga('listo');
      if (r && r.t > new Date(x.updated_at).getTime() - RELOJ) { cambiar(() => r.contenido); setRecuperado(true); }
      setFotosPendientes(await colaFotos.pendientes(carpeta));
      subirFotos();
    } catch { setCarga('error'); }
  }, [id, carpeta, poner, cambiar, subirFotos]);
  useEffect(() => { cargar(); }, [cargar]);

  // Al volver la señal, cada cierto rato si algo quedó pendiente, y al salir de la app (bloquear el
  // teléfono o ir a la cámara) se guarda sin esperar.
  useEffect(() => {
    const reintentar = () => { guardar(); subirFotos(); };
    const alOcultar = () => { if (document.visibilityState === 'hidden') guardar(); };
    window.addEventListener('online', reintentar);
    document.addEventListener('visibilitychange', alOcultar);
    return () => { window.removeEventListener('online', reintentar); document.removeEventListener('visibilitychange', alOcultar); };
  }, [guardar, subirFotos]);
  useEffect(() => {
    if (guardado !== 'sin_red' && !fotosPendientes) return;
    const t = setInterval(() => { guardar(); subirFotos(); }, ESPERA_REINTENTO);
    return () => clearInterval(t);
  }, [guardado, fotosPendientes, guardar, subirFotos]);
  useEffect(() => () => { guardar(); }, [guardar]);

  // Links de las fotos que no se sacaron en este teléfono.
  const ajenas = useMemo(() => (d ? pathsInforme(d).filter(p => !colaFotos.vista(p)).join('|') : ''), [d]);
  useEffect(() => {
    if (!ajenas) return;
    let vivo = true;
    fotosService.urls(ajenas.split('|')).then(m => { if (vivo) setUrls(m); });
    return () => { vivo = false; };
  }, [ajenas]);
  const verFoto = useCallback((path: string) => colaFotos.vista(path) || urls[path] || '', [urls]);

  /** Guarda las fotos en el teléfono y empieza a subirlas. Devuelve sus paths. */
  const agregarFotos = useCallback(async (archivos: File[]): Promise<string[]> => {
    const paths: string[] = [];
    for (const a of archivos) paths.push(await colaFotos.agregar(carpeta, a));
    setFotosPendientes(n => n + paths.length);
    subirFotos();
    return paths;
  }, [carpeta, subirFotos]);

  return {
    d, carga, cargar, cambiar, guardar, guardado, errorGuardar, recuperado, fotosPendientes, subirFotos, agregarFotos, verFoto,
    /** El informe tal como está ahora mismo (para lo que sigue después de esperar a la IA). */
    ultimo: useCallback(() => actual.current, []),
    /** Reemplaza el informe por el que devolvió la base (terminado o reabierto). */
    reemplazar: useCallback((x: InformeServicio) => { guardada.current = version.current; borrarRespaldo(x.id); setGuardado('ok'); poner(x); }, [poner]),
  };
}
export type InformeAbierto = ReturnType<typeof useInformeServicio>;
