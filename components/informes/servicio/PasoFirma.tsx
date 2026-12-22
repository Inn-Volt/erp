'use client';

/** Último paso: quien recibe firma con el dedo (opcional) y el informe queda terminado. */

import { useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import FirmaPad from '@/components/FirmaPad';
import type { InformeAbierto } from '@/hooks/useInformeServicio';
import { colaFotos } from '@/services/colaFotos';
import { informesServicio } from '@/services/informesServicio';
import { dataUriABlob } from '@/services/operacion';
import { carpetaInforme, faltaParaTerminar, porRedactar, tieneRedaccion } from '@/lib/informeServicio';
import { avisoRut, formatearRut, rutValido } from '@/lib/rut';
import { useToast } from '@/hooks/useToast';
import { confirmar } from '@/components/Dialogos';
import { CAMPO } from './Dictado';
import { Campo } from './PasoDatos';

export default function PasoFirma({ inf }: { inf: InformeAbierto }) {
  const d = inf.d!;
  const { success, error: toastError } = useToast();
  const [firma, setFirma] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const rutMalo = !!d.recibido_rut?.trim() && !rutValido(d.recibido_rut);
  const falta = faltaParaTerminar(d);
  const sinRedactar = d.puntos.some(tieneRedaccion) ? d.puntos.filter(porRedactar).length : 0;

  const terminar = async () => {
    if (firma && !d.recibido_por?.trim()) { toastError('Escribe el nombre de quien firma.'); return; }
    if (rutMalo) { toastError('El RUT no es válido: revísalo o déjalo vacío.'); return; }
    if (!firma && !(await confirmar({ mensaje: '¿Terminar el informe sin la firma del cliente?', aceptar: 'Terminar sin firma' }))) return;
    setOcupado(true);
    try {
      // Sin las fotos y la firma arriba, el informe terminado quedaría incompleto para los demás.
      let firmaPath: string | null = null;
      if (firma) firmaPath = await colaFotos.agregar(carpetaInforme(d.id), dataUriABlob(firma), { comprimir: false, ext: 'png' });
      const quedan = await inf.subirFotos();
      if (quedan) throw new Error(`Falta subir ${quedan === 1 ? 'un archivo' : `${quedan} archivos`}: espera a tener señal y vuelve a tocar «Terminar». No se ha perdido nada.`);
      if (!(await inf.guardar())) throw new Error('No hay conexión: el informe está guardado en el teléfono. Termínalo cuando tengas señal.');
      inf.reemplazar(await informesServicio.terminar(inf.ultimo()!, firmaPath));
      success('Informe terminado');
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo terminar el informe'); }
    finally { setOcupado(false); }
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-sm text-content-muted">Pásale el teléfono a quien recibe. Si no hay nadie, puedes terminarlo sin firma.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo titulo="Nombre de quien recibe"><input className={CAMPO} aria-label="Nombre de quien recibe" autoComplete="off" value={d.recibido_por || ''} placeholder={d.contacto || 'Nombre y apellido'} onChange={e => inf.cambiar(() => ({ recibido_por: e.target.value }))} /></Campo>
        <Campo titulo="RUT" ayuda="(opcional)">
          <input className={`${CAMPO} ${rutMalo ? 'border-[var(--danger)]' : ''}`} aria-label="RUT de quien recibe" aria-invalid={rutMalo} autoComplete="off" value={d.recibido_rut || ''} placeholder="12.345.678-5"
            onChange={e => inf.cambiar(() => ({ recibido_rut: e.target.value }))} onBlur={() => d.recibido_rut && inf.cambiar(x => ({ recibido_rut: formatearRut(x.recibido_rut || '') }))} />
          {rutMalo && <span className="text-[13px] text-[var(--danger)]">{avisoRut(d.recibido_rut)}</span>}
        </Campo>
      </div>
      <FirmaPad onChange={setFirma} alto={200} colorBorde="var(--border2)" colorTexto="var(--muted)" />
      {sinRedactar > 0 && <p className="m-0 rounded-xl bg-[var(--y-soft)] px-3.5 py-3 text-sm text-content">{sinRedactar === 1 ? 'Un punto todavía no está redactado' : `${sinRedactar} puntos todavía no están redactados`}: vuelve a «Informe» para actualizarlo, o saldrá con el texto anterior.</p>}
      {falta.length > 0 && <p className="m-0 text-sm text-[var(--danger)]">Falta {falta.join(' y ')}.</p>}
      <button type="button" className="btn btn-primary h-14 w-full rounded-xl text-base" disabled={ocupado || falta.length > 0} onClick={terminar}>
        {ocupado ? <Loader2 size={18} className="iv-spin" /> : <CheckCircle2 size={18} />} {firma ? 'Firmar y terminar' : 'Terminar informe'}</button>
    </div>
  );
}
