'use client';

/** Crear o editar un cliente: sus datos, los de facturación y los comerciales. Guarda y avisa con `onListo`. */

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '@/components/cotizador/ui';
import { useToast } from '@/hooks/useToast';
import { useFase } from '@/lib/fases';
import { avisoRut, formatearRut } from '@/lib/rut';
import { clientesService } from '@/services/clientes';
import type { Cliente } from '@/types';
import { ORIGENES } from '@/types/solicitud';
import s from './FormularioCliente.module.css';

type Datos = Omit<Cliente, 'id' | 'created_at' | 'updated_at'>;
const VACIO: Datos = { nombre_cliente: '', empresa: '', rut: '', email: '', telefono: '', direccion: '', notas: '', estado: 'activo' };
const DE_LA_FASE_15 = ['giro', 'comuna', 'ciudad', 'correo_dte', 'tipo_persona', 'origen', 'sin_anticipo'] as const;

function Campo({ titulo, ancho, children }: { titulo: string; ancho?: boolean; children: React.ReactNode }) {
  return <label className={ancho ? s.ancho : undefined}><span className="label-muted">{titulo}</span>{children}</label>;
}

export default function FormularioCliente({ cliente, onCerrar, onListo }: { cliente: Cliente | null; onCerrar: () => void; onListo: (c: Cliente) => void }) {
  const { success, error: toastError } = useToast();
  const [d, setD] = useState<Datos>({ ...VACIO, ...cliente });
  const [guardando, setGuardando] = useState(false);
  // Fase 15: ficha tributaria, origen y «cliente de confianza». Sin la fase no se mandan.
  const fase15 = useFase(15);
  const set = (x: Partial<Datos>) => setD(p => ({ ...p, ...x }));
  const texto = (k: keyof Datos, x: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    <input className="input" value={String(d[k] ?? '')} onChange={e => set({ [k]: e.target.value })} {...x} />;

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.nombre_cliente.trim()) return;
    setGuardando(true);
    const datos = { ...d, rut: d.rut ? formatearRut(d.rut) : d.rut };
    if (!fase15) for (const k of DE_LA_FASE_15) delete datos[k];
    try {
      const guardado = cliente ? await clientesService.update(cliente.id, datos) : await clientesService.create(datos);
      success(cliente ? 'Cliente actualizado' : 'Cliente creado');
      onListo(guardado);
    } catch (err) { toastError(err instanceof Error ? err.message : 'No se pudo guardar el cliente'); }
    finally { setGuardando(false); }
  };

  return (
    <Modal titulo={cliente ? 'Editar cliente' : 'Nuevo cliente'} onCerrar={onCerrar} ancho={580} pie={<>
      <button type="button" className="btn btn-ghost" onClick={onCerrar}>Cancelar</button>
      <button type="submit" form="form-cliente" className="btn btn-primary" disabled={guardando}>
        {guardando && <Loader2 size={13} className="iv-spin" />}{cliente ? 'Guardar cambios' : 'Crear cliente'}</button>
    </>}>
      <form id="form-cliente" onSubmit={guardar} className={s.campos}>
        <Campo titulo="Nombre o razón social *" ancho>{texto('nombre_cliente', { required: true, autoFocus: true, placeholder: 'Ej.: Juan Pérez' })}</Campo>
        <Campo titulo="Empresa">{texto('empresa', { placeholder: 'Empresa Ltda.' })}</Campo>
        <Campo titulo="RUT">{texto('rut', { placeholder: '12.345.678-9', onBlur: () => d.rut && set({ rut: formatearRut(d.rut) }) })}
          {avisoRut(d.rut) && <span className={s.aviso}>{avisoRut(d.rut)}</span>}</Campo>
        <Campo titulo="Teléfono">{texto('telefono', { type: 'tel', placeholder: '+56 9 XXXX XXXX' })}</Campo>
        <Campo titulo="Correo">{texto('email', { type: 'email', placeholder: 'cliente@empresa.cl' })}</Campo>
        <Campo titulo="Dirección" ancho>{texto('direccion', { placeholder: 'Av. Ejemplo 123, Santiago' })}</Campo>
        {fase15 && <>
          <h3>Datos para facturar</h3>
          <Campo titulo="Giro">{texto('giro', { placeholder: 'Servicios odontológicos' })}</Campo>
          <Campo titulo="Es">
            <select className="input" value={d.tipo_persona || ''} onChange={e => set({ tipo_persona: (e.target.value || null) as Cliente['tipo_persona'] })}>
              <option value="">Sin indicar</option><option value="empresa">Empresa (factura)</option><option value="persona">Persona (boleta o factura)</option>
            </select></Campo>
          <Campo titulo="Comuna">{texto('comuna', { placeholder: 'Providencia' })}</Campo>
          <Campo titulo="Ciudad">{texto('ciudad', { placeholder: 'Santiago' })}</Campo>
          <Campo titulo="Correo para la factura electrónica" ancho>{texto('correo_dte', { type: 'email', placeholder: 'dte@empresa.cl (si es otro)' })}</Campo>
          <h3>Comercial</h3>
          <Campo titulo="¿Cómo llegó?">
            <select className="input" value={d.origen || ''} onChange={e => set({ origen: e.target.value || null })}>
              <option value="">Sin indicar</option>{ORIGENES.map(o => <option key={o} value={o}>{o}</option>)}
            </select></Campo>
          <label className={s.confianza}><input type="checkbox" checked={!!d.sin_anticipo} onChange={e => set({ sin_anticipo: e.target.checked })} /> Cliente de confianza: puede partir sin anticipo</label>
        </>}
        {cliente?.estado_pago !== undefined && <>
          <Campo titulo="Estado de pago">
            <select className="input" value={d.estado_pago || 'al_dia'} onChange={e => set({ estado_pago: e.target.value as Cliente['estado_pago'] })}>
              <option value="al_dia">Al día</option><option value="atrasado">Atrasado (avisa al cotizar)</option><option value="bloqueado">Bloqueado (no se le envían cotizaciones)</option>
            </select></Campo>
          <Campo titulo="Nota de pago">{texto('nota_pago', { placeholder: 'Factura 1234 vencida hace 60 días' })}</Campo>
        </>}
        <Campo titulo="Notas" ancho><textarea className="input" value={d.notas || ''} onChange={e => set({ notas: e.target.value })} rows={2} placeholder="Observaciones internas…" style={{ resize: 'vertical' }} /></Campo>
      </form>
    </Modal>
  );
}
