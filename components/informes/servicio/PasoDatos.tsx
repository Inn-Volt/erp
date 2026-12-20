'use client';

/** Paso 1: el servicio y a quién va el informe. Todo se puede completar después; en terreno lo urgente son los puntos. */

import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { TIPOS_INFORME, type InformeServicio } from '@/lib/informeServicio';
import type { Cambiar } from '@/hooks/useInformeServicio';
import { TIPO_SERVICIO_OPCIONES } from '@/types/solicitud';
import { vendedoresService } from '@/services/vendedores';
import type { Vendedor } from '@/types';
import { CAMPO, TextoDictado } from './Dictado';
import ElegirCliente from './ElegirCliente';

export const horaAhora = () => { const h = new Date(); return `${String(h.getHours()).padStart(2, '0')}:${String(h.getMinutes()).padStart(2, '0')}`; };

export function Campo({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-[0.9rem] font-semibold text-content">{titulo}{ayuda && <span className="font-normal text-content-muted"> {ayuda}</span>}</p>
      {children}
    </div>
  );
}

export const chip = (activo: boolean) =>
  `min-h-10 rounded-full border px-3.5 py-1.5 text-[0.88rem] ${activo ? 'border-[var(--y-brand)] bg-[var(--y-soft)] font-semibold text-content' : 'border-line bg-surface text-content-muted'}`;

export default function PasoDatos({ d, cambiar }: { d: InformeServicio; cambiar: Cambiar }) {
  const [personas, setPersonas] = useState<Vendedor[]>([]);
  useEffect(() => { vendedoresService.mapa().then(m => setPersonas(Object.values(m).sort((a, b) => a.nombre.localeCompare(b.nombre)))); }, []);
  const responsable = personas.find(p => p.id === d.tecnico_id);
  const hora = (k: 'hora_inicio' | 'hora_termino', etiqueta: string) => (
    <Campo titulo={etiqueta}>
      <div className="flex gap-2">
        <input type="time" aria-label={etiqueta} className={`${CAMPO} min-w-0`} value={d[k]?.slice(0, 5) || ''} onChange={e => cambiar(() => ({ [k]: e.target.value || null }))} />
        {!d[k] && <button type="button" className="btn btn-ghost h-[50px] shrink-0 rounded-xl px-3" onClick={() => cambiar(() => ({ [k]: horaAhora() }))}><Clock size={15} /> Ahora</button>}
      </div>
    </Campo>
  );
  return (
    <div className="flex flex-col gap-5">
      <Campo titulo="Cliente">
        <ElegirCliente id={d.cliente_id} nombre={d.cliente_nombre}
          onElegir={c => cambiar(x => ({
            cliente_id: c.cliente_id, cliente_nombre: c.cliente_nombre, cliente_rut: c.cliente_rut,
            ...(c.cliente_id ? { direccion: c.direccion || x.direccion, contacto: c.contacto || x.contacto } : {}),
          }))} />
      </Campo>
      <Campo titulo="Dirección"><input className={CAMPO} aria-label="Dirección" value={d.direccion || ''} placeholder="Dónde se hizo el servicio" onChange={e => cambiar(() => ({ direccion: e.target.value }))} /></Campo>
      <Campo titulo="Tipo de servicio">
        <div className="flex flex-wrap gap-2">
          {TIPOS_INFORME.map(t => <button key={t.clave} type="button" aria-pressed={d.tipo === t.clave} className={chip(d.tipo === t.clave)} onClick={() => cambiar(() => ({ tipo: t.clave }))}>{t.nombre}</button>)}
        </div>
      </Campo>
      <Campo titulo="Especialidad" ayuda="(una o varias)">
        <div className="flex flex-wrap gap-2">
          {TIPO_SERVICIO_OPCIONES.filter(s => s.key !== 'otro' && s.key !== 'mantencion').map(s => {
            const on = d.servicios.includes(s.key);
            return <button key={s.key} type="button" aria-pressed={on} className={chip(on)} onClick={() => cambiar(x => ({ servicios: on ? x.servicios.filter(k => k !== s.key) : [...x.servicios, s.key] }))}>{s.label}</button>;
          })}
        </div>
      </Campo>
      <Campo titulo="Qué pidió el cliente" ayuda="(opcional)">
        <TextoDictado etiqueta="Qué pidió el cliente" filas={2} valor={d.motivo || ''} placeholder="Ej.: revisar por qué se corta la luz del estacionamiento"
          onCambiar={f => cambiar(x => ({ motivo: f(x.motivo || '') }))} />
      </Campo>
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo titulo="Fecha"><input type="date" aria-label="Fecha" className={CAMPO} value={d.fecha} onChange={e => { const fecha = e.target.value; if (fecha) cambiar(() => ({ fecha })); }} /></Campo>
        {hora('hora_inicio', 'Llegada')}
        {hora('hora_termino', 'Salida')}
      </div>
      <Campo titulo="Quién recibió en el lugar" ayuda="(opcional)"><input className={CAMPO} aria-label="Quién recibió en el lugar" value={d.contacto || ''} placeholder="Nombre y cargo" onChange={e => cambiar(() => ({ contacto: e.target.value }))} /></Campo>
      {personas.length > 0 && (
        <Campo titulo="Responsable técnico" ayuda="(firma el informe)">
          <select aria-label="Responsable técnico" className={CAMPO} value={d.tecnico_id || ''} onChange={e => { const tecnico_id = e.target.value || null; cambiar(() => ({ tecnico_id })); }}>
            {!responsable && <option value="">Elegir…</option>}
            {personas.filter(p => p.activo || p.id === d.tecnico_id).map(p => <option key={p.id} value={p.id}>{[p.nombre, p.cargo].filter(Boolean).join(' — ')}</option>)}
          </select>
          {responsable && !responsable.cargo?.trim() && <p className="m-0 text-[0.84rem] text-content-muted">Su cargo no está en su cuenta: el informe saldrá solo con el nombre. Se completa en «Mi cuenta».</p>}
        </Campo>
      )}
      <Campo titulo="Título del informe" ayuda="(si lo dejas vacío, lo propone la IA)"><input className={CAMPO} aria-label="Título del informe" value={d.titulo} placeholder="Ej.: Diagnóstico eléctrico de áreas comunes" onChange={e => cambiar(() => ({ titulo: e.target.value }))} /></Campo>
    </div>
  );
}
