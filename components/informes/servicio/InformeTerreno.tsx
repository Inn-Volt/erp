'use client';

/**
 * El informe de servicio a pantalla completa, pensado para el celular en terreno (como el de TecApp):
 * Datos → puntos con fotos → cierre → informe redactado → firma. Se avanza sin obligar a completar
 * nada; solo para terminarlo se piden el cliente y al menos un punto.
 */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, CloudOff, Loader2, X } from 'lucide-react';
import { useInformeServicio, type InformeAbierto } from '@/hooks/useInformeServicio';
import { usePermisos } from '@/hooks/usePermisos';
import { useToast } from '@/hooks/useToast';
import { informesServicio } from '@/services/informesServicio';
import { folioServicio, tipoInforme } from '@/lib/informeServicio';
import { confirmar } from '@/components/Dialogos';
import PasoDatos from './PasoDatos';
import PasoPuntos from './PasoPuntos';
import PasoCierre from './PasoCierre';
import PasoInforme from './PasoInforme';
import PasoFirma from './PasoFirma';
import InformeLectura from './InformeLectura';
import { RendirAqui } from '@/components/gastos/GastosDe';
import { destinoInforme } from '@/lib/destinoGasto';

type Paso = 'datos' | 'puntos' | 'cierre' | 'informe' | 'firma';

export default function InformeTerreno({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const inf = useInformeServicio(id);
  return <PantallaInforme inf={inf} onCerrar={onCerrar} />;
}

/** Lo que se ve, con el informe ya abierto por su hook. */
export function PantallaInforme({ inf, onCerrar }: { inf: InformeAbierto; onCerrar: () => void }) {
  const { puede } = usePermisos();
  const { error: toastError, warning } = useToast();
  const [elegido, setElegido] = useState<Paso | null>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  const { d, carga, guardado, recuperado } = inf;

  useEffect(() => { const a = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = a; }; }, []);
  useEffect(() => { if (recuperado) warning('Se recuperó lo que no alcanzó a guardarse.'); }, [recuperado, warning]);
  useEffect(() => { cuerpo.current?.scrollTo({ top: 0 }); }, [elegido]);

  const def = tipoInforme(d?.tipo);
  const pasos: { clave: Paso; nombre: string }[] = [
    { clave: 'datos', nombre: 'Datos' }, { clave: 'puntos', nombre: def.puntos },
    ...(def.trabajo ? [{ clave: 'cierre' as const, nombre: 'Cierre' }] : []),
    { clave: 'informe', nombre: 'Informe' }, { clave: 'firma', nombre: 'Firma' },
  ];
  // Con el cliente puesto se parte en los puntos: es a lo que se entra en terreno.
  const i = Math.max(0, pasos.findIndex(p => p.clave === (elegido ?? (d?.cliente_nombre.trim() ? 'puntos' : 'datos'))));
  const paso = pasos[i].clave;
  const terminado = d?.estado === 'terminado';
  const edita = !!d && !terminado && puede('informes.crear');

  const cerrar = async () => {
    // Con mala señal no se deja esperando: lo escrito ya está en el teléfono.
    const arriba = !edita || await Promise.race([inf.guardar(), new Promise<boolean>(r => setTimeout(() => r(false), 4000))]);
    if (!arriba) warning('Sin conexión: todo quedó guardado en este teléfono y se subirá al volver a abrirlo.');
    onCerrar();
  };
  const reabrir = async () => {
    if (!(await confirmar({ mensaje: d!.firmado_at ? '¿Abrir el informe para corregirlo? La firma del cliente se borra, porque firmó esta versión: habrá que pedirla de nuevo.' : '¿Abrir el informe para corregirlo?', aceptar: 'Corregir' }))) return;
    try { inf.reemplazar(await informesServicio.reabrir(d!.id)); setElegido('informe'); }
    catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo abrir'); }
  };

  const fotosPorSubir = inf.fotosPendientes ? `${inf.fotosPendientes} ${inf.fotosPendientes === 1 ? 'foto' : 'fotos'} por subir` : '';
  const estado = !d ? '' : terminado ? 'Terminado' : guardado === 'sin_red' ? `Sin señal · guardado en el teléfono${fotosPorSubir ? ` · ${fotosPorSubir}` : ''}`
    : guardado === 'error' ? `No se pudo guardar: ${inf.errorGuardar}` : fotosPorSubir || (guardado === 'ok' ? 'Guardado' : 'Guardando…');
  const alerta = guardado === 'sin_red' || guardado === 'error';

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Informe de servicio" className="fixed inset-x-0 top-0 flex h-dvh flex-col bg-surface-2" style={{ zIndex: 9990 }}>
      <header className="shrink-0 border-b border-line bg-surface" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div className="flex items-center gap-3 px-3 py-2.5">
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="btn btn-ghost h-11 w-11 shrink-0 p-0"><X size={18} /></button>
          <div className="min-w-0 flex-1">
            <p className="m-0 truncate text-base font-bold text-content">{d ? d.cliente_nombre.trim() || 'Informe nuevo' : 'Informe'}</p>
            <p className={`m-0 truncate text-[13px] ${alerta ? 'font-semibold text-[var(--danger)]' : 'text-content-muted'}`} role="status">
              {alerta && <CloudOff size={13} className="mr-1 inline align-[-2px]" />}{d ? `${folioServicio(d.folio)} · ${estado}` : ''}</p>
          </div>
          {d && edita && <RendirAqui destino={destinoInforme(d)} texto="Gasto" className="btn btn-ghost h-11 shrink-0 px-3" />}
        </div>
        {edita && (
          <nav className="flex px-3 pb-2.5" aria-label="Pasos del informe">
            {pasos.map((p, n) => (
              <button key={p.clave} type="button" onClick={() => setElegido(p.clave)} aria-current={n === i ? 'step' : undefined} className="min-w-0 flex-1 px-0.5 pt-1.5 text-left">
                <span className={`block h-1 rounded-full ${n <= i ? 'bg-[var(--y-brand)]' : 'bg-line'}`} />
                <span className={`mt-1 block truncate text-xs ${n === i ? 'font-bold text-content' : 'text-content-muted'}`}>{p.nombre}</span>
              </button>
            ))}
          </nav>
        )}
      </header>

      <div ref={cuerpo} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3.5 py-5">
        <div className="mx-auto max-w-[760px]">
          {carga === 'cargando' && <div className="flex justify-center py-20"><Loader2 size={26} className="iv-spin text-content-muted" /></div>}
          {carga === 'no_existe' && <p className="py-16 text-center text-content-muted">Este informe no existe o no tienes acceso a él.</p>}
          {carga === 'error' && (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <p className="m-0 text-content">No se pudo abrir el informe. Revisa tu conexión.</p>
              <button type="button" className="btn btn-primary" onClick={inf.cargar}>Reintentar</button>
            </div>
          )}
          {carga === 'listo' && d && (!edita ? <InformeLectura d={d} verFoto={inf.verFoto} onReabrir={terminado && puede('informes.crear') ? reabrir : undefined} /> : <>
            {paso === 'datos' && <PasoDatos d={d} cambiar={inf.cambiar} />}
            {paso === 'puntos' && <PasoPuntos inf={inf} />}
            {paso === 'cierre' && <PasoCierre d={d} cambiar={inf.cambiar} />}
            {paso === 'informe' && <PasoInforme inf={inf} />}
            {paso === 'firma' && <PasoFirma inf={inf} />}
          </>)}
        </div>
      </div>

      {carga === 'listo' && edita && (
        <footer className="flex shrink-0 gap-2.5 border-t border-line bg-surface px-3 pt-2.5" style={{ paddingBottom: 'calc(0.65rem + env(safe-area-inset-bottom, 0px))' }}>
          {i > 0 && <button type="button" className="btn btn-ghost h-12 rounded-xl px-4" onClick={() => setElegido(pasos[i - 1].clave)}><ArrowLeft size={17} /> Atrás</button>}
          {i < pasos.length - 1
            ? <button type="button" className="btn btn-primary h-12 flex-1 rounded-xl text-base" onClick={() => setElegido(pasos[i + 1].clave)}>{pasos[i + 1].nombre} <ArrowRight size={17} /></button>
            : <button type="button" className="btn btn-ghost h-12 flex-1 rounded-xl" onClick={cerrar}>Guardar y salir</button>}
        </footer>
      )}
    </div>,
    document.body,
  );
}
