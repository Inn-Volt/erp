'use client';

/**
 * Editar una cotización entre varios (fase 43). Los que la tienen abierta comparten un canal privado de
 * Supabase Realtime: ahí va lo que cada uno cambia (cada 0,2 s), dónde está y cuándo se guardó. Qué se
 * manda y qué queda si dos cambian lo mismo lo decide lib/cotizador/enVivo.ts.
 *
 * No reemplaza guardar: la base sigue siendo la que manda. Sin internet (o sin la fase 43) cada uno
 * edita lo suyo, y al volver o al guardar se juntan los cambios.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { useFase } from '@/lib/fases';
import { nuevoId } from '@/lib/cotizador/calculo';
import type { CotizacionDoc } from '@/lib/cotizador/tipos';
import { alGuardarOtro, aplicar, diferencias, enTandas, lugarDe, Registro, type Cambio, type Sellado, type Visto } from '@/lib/cotizador/enVivo';

/** Alguien que tiene la cotización abierta (uno por ventana). */
export interface PersonaViva { id: string; usuario: string; nombre: string; color: number }
type Presente = { usuario: string; nombre: string };
/** Dónde está alguien, desde cuándo (`n`, para saber quién llegó primero) y hasta qué hora vale sin que haga nada. */
interface Foco { lugar: string; n: number; hasta: number }

export interface EnVivo {
  /** La base tiene lo que hace falta y la cotización ya está guardada. */
  disponible: boolean;
  /** null: todavía no se conecta; false: se cortó (se reconecta solo). */
  conectado: boolean | null;
  /** Los demás (sin esta ventana). */
  personas: PersonaViva[];
  /** Dónde está cada uno: el `data-vivo` de esa zona de la pantalla. */
  marcas: { lugar: string; persona: PersonaViva }[];
  /** Quién está escribiendo ese texto desde antes: se espera a que termine. */
  ocupado: (lugar: string) => PersonaViva | null;
  estoyEn: (lugar: string | null) => void;
  /** Para que no guarden todos a la vez: 0 el primero, 1 el segundo… */
  turno: number;
  /** Hasta dónde llega lo que se va a guardar (se pide antes de guardar). */
  marca: () => Visto;
  /** Se guardó, o cambió de estado: los demás se ponen al día. */
  avisarGuardada: (visto: Visto) => void;
}

const CADA = 200;
/** Sin hacer nada por ese rato, ya no se considera que está escribiendo ahí. */
const QUIETO = 90_000;
/** Cuántos colores hay para distinguir a las personas (--vivo-0, --vivo-1… en globals.css). */
const COLORES = 5;

/** El canal anterior se está cerrando: el mismo nombre no se puede volver a abrir hasta que termine. */
let cerrando: Promise<unknown> = Promise.resolve();

export function useEnVivo({ id, usuario, escribe, edita, doc, guardado, onCambios, onGuardada }: {
  /** La cotización guardada; null mientras es nueva. */
  id: string | null;
  usuario: { id: string; nombre: string } | null;
  /** Puede cambiar cotizaciones o su estado (los demás solo miran). */
  escribe: boolean;
  /** Puede editar esta: tiene permiso y está en borrador. */
  edita: boolean;
  doc: CotizacionDoc;
  /** Lo último que se sabe que está en la base. */
  guardado: CotizacionDoc;
  /** Lo que cambió otro, para ponerlo en la pantalla. */
  onCambios: (cambios: Cambio[]) => void;
  /** La base puede tener algo nuevo (otro guardó, o se volvió a conectar). `alDia` pone en la pantalla lo que se leyó de ella. */
  onGuardada: (quien: string | null, alDia: (deLaBase: CotizacionDoc) => void) => void;
}): EnVivo {
  const lista = useFase(43);
  const usuarioId = usuario?.id ?? null;
  const nombre = usuario?.nombre ?? '';
  const disponible = lista && !!id && !!usuarioId;

  const [yo] = useState(() => nuevoId().slice(0, 8));
  const [conectado, setConectado] = useState<boolean | null>(null);
  const [personas, setPersonas] = useState<PersonaViva[]>([]);
  const [focos, setFocos] = useState<Record<string, Foco>>({});
  const [mio, setMio] = useState<Foco | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());

  const canal = useRef<RealtimeChannel | null>(null);
  const registro = useRef<Registro | null>(null);
  const compartido = useRef(guardado);   // lo que ya tienen los demás
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const salida = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const aqui = useRef<Foco | null>(null);
  /** Guardé sin conexión: se avisa al volver. */
  const porAvisar = useRef<Visto | null>(null);
  const hoy = useRef({ doc, guardado, onCambios, onGuardada, edita, escribe });
  useLayoutEffect(() => { hoy.current = { doc, guardado, onCambios, onGuardada, edita, escribe }; });

  const mandar = useCallback((event: string, datos: Record<string, unknown>): boolean => {
    if (!canal.current || !hoy.current.escribe) return false;
    void canal.current.send({ type: 'broadcast', event, payload: { de: yo, ...datos } });
    return true;
  }, [yo]);

  const sigoAqui = useCallback(() => {
    const f = aqui.current;
    if (!f || f.hasta - Date.now() > QUIETO - 10_000) return;
    aqui.current = { ...f, hasta: Date.now() + QUIETO };
    setMio(aqui.current);
  }, []);

  /** Manda lo que cambié desde la última vez (sin conexión queda anotado y sale al volver). */
  const emitir = useCallback(() => {
    clearTimeout(espera.current);
    espera.current = undefined;
    const r = registro.current;
    if (!r) return;
    const cambios = diferencias(compartido.current, hoy.current.doc);
    compartido.current = hoy.current.doc;
    if (!cambios.length || !hoy.current.edita) return;
    for (const t of enTandas(r.sellar(cambios))) mandar('cambios', { cambios: t });
    sigoAqui();
  }, [mandar, sigoAqui]);

  useEffect(() => {
    if (registro.current && doc !== compartido.current) espera.current ??= setTimeout(emitir, CADA);
  }, [doc, emitir]);

  /** Lo de otro, en la pantalla. Al tiro (flushSync): lo que se mande después ya parte de ahí. */
  const poner = useCallback((cambios: Cambio[]) => {
    if (!cambios.length) return;
    compartido.current = aplicar(compartido.current, cambios);
    flushSync(() => hoy.current.onCambios(cambios));
  }, []);

  useEffect(() => {
    if (!disponible) return;
    let vivo = true;
    let c: RealtimeChannel | null = null;
    const r = new Registro(yo);
    registro.current = r;
    compartido.current = hoy.current.guardado;   // lo escrito antes de conectarse también se manda

    const recibir = (de: string, cambios: Sellado[]) => {
      emitir();   // lo mío toma su número antes de comparar
      poner(r.recibir(cambios));
      const lugares = cambios.map(x => lugarDe(x.k)).filter((x): x is string => !!x);
      setFocos(f => {
        const previo = f[de];
        const lugar = previo && lugares.includes(previo.lugar) ? previo.lugar : lugares[0] ?? previo?.lugar;
        if (!lugar) return f;
        const sigue = previo?.lugar === lugar && previo.hasta > Date.now();
        return { ...f, [de]: { lugar, n: sigue ? previo.n : cambios[0].n, hasta: Date.now() + QUIETO } };
      });
    };
    /** A quien entra (o a todos, al volver de un corte): lo que aún no se guarda y dónde estoy. */
    const contar = (para: string | null) => {
      emitir();
      for (const cambios of enTandas(r.resumen(hoy.current.guardado, hoy.current.doc))) mandar('resumen', { para, cambios });
      if (aqui.current) mandar('foco', { lugar: aqui.current.lugar, n: aqui.current.n });
    };
    const ponerseAlDia = (quien: string | null, visto: Visto) => hoy.current.onGuardada(quien, deLaBase => {
      if (!vivo) return;
      emitir();
      poner(diferencias(hoy.current.doc, alGuardarOtro(r, hoy.current.guardado, hoy.current.doc, deLaBase, visto)));
    });

    void cerrando.then(() => supabase.realtime.setAuth()).then(() => {
      if (!vivo) return;
      const nuevo = supabase.channel(`cotizacion:${id}`, { config: { private: true, broadcast: { self: false }, presence: { key: yo } } });
      c = nuevo;
      const quien = (de: string) => nuevo.presenceState<Presente>()[de]?.[0]?.nombre || 'Otra persona';
      nuevo
        .on('broadcast', { event: 'cambios' }, ({ payload }) => recibir(payload.de, payload.cambios))
        .on('broadcast', { event: 'resumen' }, ({ payload }) => {
          if (payload.para && payload.para !== yo) return;
          emitir();
          poner(r.recibir(payload.cambios));
        })
        .on('broadcast', { event: 'foco' }, ({ payload }) => {
          r.oir(payload.n);
          setFocos(f => {
            const otros = { ...f };
            delete otros[payload.de];
            return payload.lugar ? { ...otros, [payload.de]: { lugar: payload.lugar, n: payload.n, hasta: Date.now() + QUIETO } } : otros;
          });
        })
        .on('broadcast', { event: 'guardada' }, ({ payload }) => ponerseAlDia(quien(payload.de), payload.visto))
        .on('presence', { event: 'sync' }, () => {
          const todos = Object.entries(nuevo.presenceState<Presente>()).filter(([k]) => k !== yo).sort(([a], [b]) => a.localeCompare(b));
          setPersonas(todos.map(([k, [p]], i) => ({ id: k, usuario: p.usuario, nombre: p.usuario === usuarioId ? 'Tú, en otra ventana' : p.nombre, color: i % COLORES })));
          setFocos(f => Object.fromEntries(Object.entries(f).filter(([k]) => todos.some(([t]) => t === k))));
        })
        .on('presence', { event: 'join' }, ({ key }) => { if (key !== yo) contar(key); })
        .subscribe(estado => {
          if (!vivo) return;
          const dentro = estado === 'SUBSCRIBED';
          canal.current = dentro ? nuevo : null;
          // Sin haber entrado nunca (sin permiso, sin red) no hay nada que avisar: se edita como siempre.
          setConectado(antes => (dentro ? true : antes === null ? null : false));
          if (!dentro) return;
          void nuevo.track({ usuario: usuarioId, nombre });
          if (porAvisar.current && mandar('guardada', { visto: porAvisar.current })) porAvisar.current = null;
          contar(null);
          ponerseAlDia(null, {});   // lo que otro guardó entre que se abrió (o se cortó) y ahora
        });
    }).catch(() => { /* sin sesión o sin red: se edita igual, y se junta al guardar */ });

    return () => {
      emitir();
      vivo = false;
      registro.current = null;
      canal.current = null;
      if (c) cerrando = supabase.removeChannel(c).catch(() => {});
      setConectado(null); setPersonas([]); setFocos({});
    };
  }, [disponible, id, usuarioId, nombre, yo, emitir, poner, mandar]);

  // Quien se quedó quieto deja de ocupar el lugar, aunque nadie más haga nada.
  const hayFocos = Object.keys(focos).length > 0;
  useEffect(() => {
    if (!hayFocos) return;
    const t = setInterval(() => setAhora(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [hayFocos]);

  const estoyEn = useCallback((lugar: string | null) => {
    clearTimeout(salida.current);
    const ir = () => {
      const r = registro.current;
      if (!r || !hoy.current.edita) return;
      if ((aqui.current?.lugar ?? null) === lugar) { sigoAqui(); return; }
      const n = r.siguiente();
      aqui.current = lugar ? { lugar, n, hasta: Date.now() + QUIETO } : null;
      setMio(aqui.current);
      mandar('foco', { lugar, n });
    };
    // Al pasar de un campo a otro se sale de uno y se entra al siguiente: solo se avisa el siguiente.
    if (lugar) ir(); else salida.current = setTimeout(ir, 200);
  }, [mandar, sigoAqui]);

  const marca = useCallback(() => { emitir(); return registro.current?.visto() ?? {}; }, [emitir]);
  const avisarGuardada = useCallback((visto: Visto) => { porAvisar.current = mandar('guardada', { visto }) ? null : visto; }, [mandar]);

  return useMemo(() => {
    const activos = Object.entries(focos).filter(([, f]) => f.hasta > ahora);
    const persona = (de: string) => personas.find(p => p.id === de) || null;
    const yoEn = mio && mio.hasta > ahora ? mio : null;
    return {
      disponible, conectado, personas,
      marcas: activos.flatMap(([de, f]) => { const p = persona(de); return p ? [{ lugar: f.lugar, persona: p }] : []; }),
      ocupado: lugar => {
        const antes = activos.find(([de, f]) => f.lugar === lugar && (yoEn?.lugar !== lugar || f.n < yoEn.n || (f.n === yoEn.n && de < yo)));
        return antes ? persona(antes[0]) : null;
      },
      estoyEn, turno: [yo, ...personas.map(p => p.id)].sort().indexOf(yo), marca, avisarGuardada,
    };
  }, [disponible, conectado, personas, focos, mio, ahora, yo, estoyEn, marca, avisarGuardada]);
}
