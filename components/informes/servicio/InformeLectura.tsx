'use client';

/** El informe terminado, para leerlo en pantalla (sin editar). */

import { CheckCircle2, RotateCcw } from 'lucide-react';
import { CAMPOS_REDACCION, lineas, nombreResultado, textosPunto, tipoInforme, tituloPunto, type InformeServicio } from '@/lib/informeServicio';
import { puntosDe } from '@/lib/informeServicioDoc';
import { formatDate } from '@/utils';
import FotosPunto from './FotosPunto';
import PDFInforme from './PDFInforme';
import CotizarInforme from './CotizarInforme';
import GastosDe from '@/components/gastos/GastosDe';
import { destinoInforme } from '@/lib/destinoGasto';
import { PuntoPrioridad } from './PasoPuntos';

export default function InformeLectura({ d, verFoto, onReabrir }: { d: InformeServicio; verFoto: (path: string) => string; onReabrir?: () => void }) {
  const def = tipoInforme(d.tipo);
  const terminado = d.estado === 'terminado';
  const horas = [d.hora_inicio, d.hora_termino].filter(Boolean).map(h => h!.slice(0, 5)).join(' a ');
  const ficha = ([['Cliente', d.cliente_nombre], ['Dirección', d.direccion], ['Fecha', `${formatDate(d.fecha)}${horas ? ` · ${horas}` : ''}`], ['Instalación', d.instalacion], ['Recibió en el lugar', d.contacto], ['Motivo', d.motivo], ['Responsable', [d.responsable_nombre, d.responsable_cargo].filter(Boolean).join(' — ')]] as const).filter(([, v]) => v);
  const bloque = (titulo: string, texto?: string | null) => texto?.trim() ? <div><h2 className="m-0 mb-1.5 text-base font-bold">{titulo}</h2><p className="m-0 whitespace-pre-wrap leading-relaxed">{texto}</p></div> : null;
  const pasos = lineas(d.proximos_pasos), materiales = def.trabajo ? d.materiales.filter(m => m.descripcion.trim()) : [];
  return (
    <article className="flex flex-col gap-6 text-base text-content">
      {terminado && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[var(--success-soft)] px-4 py-3.5">
          <CheckCircle2 size={20} className="text-[var(--success)]" />
          <p className="m-0 min-w-0 flex-1 font-semibold">{d.firmado_at ? `Terminado y firmado por ${d.recibido_por}` : 'Informe terminado'}<span className="block text-[13px] font-normal text-content-muted">{formatDate(d.terminado_at)}</span></p>
          {onReabrir && <button type="button" className="btn btn-ghost h-11 rounded-full" onClick={onReabrir}><RotateCcw size={15} /> Corregir</button>}
        </div>
      )}
      <CotizarInforme d={d} />
      <PDFInforme d={d} />
      <GastosDe destino={destinoInforme(d)} />
      <header>
        <p className="m-0 text-sm text-content-muted">{d.subtitulo?.trim() || def.nombre}</p>
        <h1 className="m-0 text-[1.35rem] font-bold leading-tight">{d.titulo || 'Informe técnico'}</h1>
      </header>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5">{ficha.map(([k, v]) => <div key={k} className="contents"><dt className="text-content-muted">{k}</dt><dd className="m-0">{v}</dd></div>)}</dl>
      {bloque('Antecedentes y objetivo', d.resumen)}
      <div className="flex flex-col gap-6">
        <h2 className="m-0 text-base font-bold">{def.puntos}</h2>
        {puntosDe(d).map((p, i) => {
          const t = textosPunto(p);
          return (
            <section key={p.id} className="flex flex-col gap-2.5 border-t border-line pt-4">
              <div className="flex items-start justify-between gap-3"><h3 className="m-0 text-base font-bold">{i + 1}. {tituloPunto(p, i + 1, def)}</h3><PuntoPrioridad valor={p.prioridad} /></div>
              {CAMPOS_REDACCION.filter(c => t[c.clave].trim()).map(c => <p key={c.clave} className="m-0 whitespace-pre-wrap leading-relaxed"><b>{c.etiqueta}.</b> {t[c.clave]}</p>)}
              <FotosPunto fotos={p.fotos} verFoto={verFoto} editable={false} onCambiar={() => {}} onBorrar={() => {}} />
            </section>
          );
        })}
      </div>
      {materiales.length > 0 && <div><h2 className="m-0 mb-1.5 text-base font-bold">Materiales usados</h2><ul className="m-0 list-disc pl-5">{materiales.map((m, i) => <li key={i}>{m.descripcion}{m.cantidad ? ` — ${m.cantidad}` : ''}</li>)}</ul></div>}
      {def.trabajo && bloque('Resultado', nombreResultado(d.resultado))}
      {def.trabajo && bloque('Conclusión', d.conclusion?.trim() || d.notas_cierre)}
      {pasos.length > 0 && <div><h2 className="m-0 mb-1.5 text-base font-bold">{def.trabajo ? 'Próximos pasos' : 'Consideraciones para ejecutar los trabajos'}</h2><ol className="m-0 list-decimal pl-5 leading-relaxed">{pasos.map((p, i) => <li key={i}>{p}</li>)}</ol></div>}
      {d.firma_path && verFoto(d.firma_path) && (
        <div><img src={verFoto(d.firma_path)} alt={`Firma de ${d.recibido_por}`} className="h-24 rounded-lg bg-white object-contain" /><p className="m-0 mt-1 text-sm">{d.recibido_por}{d.recibido_rut ? ` · RUT ${d.recibido_rut}` : ''}</p></div>
      )}
    </article>
  );
}
