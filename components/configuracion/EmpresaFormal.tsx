'use client';

/**
 * Configuración → Pasar a empresa formal (fase 28): lo que falta para facturar con IVA, con el estado
 * de cada cosa (lista / falta) y dónde se completa. No cambia nada solo: la facturación se activa (o
 * se pausa) con su botón y una confirmación. Lee los datos de la empresa, la configuración de la
 * factura electrónica (estadoDTE) y los ajustes (facturación activa, PPM, retención de honorarios).
 * Con la fase 36 se factura por abono: OpenFactura es opcional (se puede emitir en el portal del SII).
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, CircleDashed, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import NoCargo from '@/components/NoCargo';
import { useFase } from '@/lib/fases';
import { rutValido } from '@/lib/rut';
import { estadoDTE } from '@/components/facturacion/FacturaElectronica';
import { cobranzaService } from '@/services/cobranza';
import { useToast } from '@/hooks/useToast';
import s from './EmpresaFormal.module.css';
import { confirmar } from '@/components/Dialogos';

interface Punto { clave: string; texto: string; listo: boolean; opcional?: boolean; detalle?: string; href?: string; enlace?: string }

export default function EmpresaFormal() {
  const { success, error: toastError } = useToast();
  const [puntos, setPuntos] = useState<Punto[] | null>(null);
  const [aj, setAj] = useState<{ facturacion_activa: boolean; ppm_pct: number; retencion_honorarios: number | null } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const porAbono = useFase(36);

  const cargar = useCallback(async () => {
    const [emp, dte, a] = await Promise.all([
      supabase.from('empresas').select('rut, giro, direccion').limit(1),
      estadoDTE(true),
      supabase.from('ajustes_cotizacion').select('facturacion_activa, ppm_pct, retencion_honorarios').eq('id', 1).maybeSingle(),
    ]);
    if (emp.error || a.error || dte.fallo) throw emp.error || a.error || new Error('factura electrónica');
    setFallo(false);
    const e = ((emp.data || [])[0] || {}) as { rut?: string; giro?: string; direccion?: string };
    const x = (a.data || {}) as { facturacion_activa?: boolean; ppm_pct?: number; retencion_honorarios?: number | null };
    setAj({ facturacion_activa: !!x.facturacion_activa, ppm_pct: Number(x.ppm_pct) || 0, retencion_honorarios: x.retencion_honorarios ?? null });
    setPuntos([
      { clave: 'rut', texto: 'RUT de la empresa', listo: rutValido(e.rut || ''), href: '#empresa', enlace: 'Datos de la empresa (arriba)' },
      { clave: 'giro', texto: 'Giro', listo: !!e.giro?.trim(), href: '#empresa', enlace: 'Datos de la empresa (arriba)' },
      { clave: 'direccion', texto: 'Dirección', listo: !!e.direccion?.trim(), href: '#empresa', enlace: 'Datos de la empresa (arriba)' },
      { clave: 'acteco', texto: 'Código de actividad económica y comuna', listo: !!dte.acteco && !!dte.comuna, href: '#factura-electronica', enlace: 'Factura electrónica (abajo)' },
      { clave: 'dte', texto: porAbono ? 'Factura electrónica conectada (opcional)' : 'Factura electrónica conectada', listo: !!dte.configurado && dte.tieneClave !== false,
        opcional: porAbono,
        detalle: dte.configurado ? (dte.ambiente === 'prueba' ? 'en ambiente de prueba: no vale ante el SII' : 'en producción')
          : porAbono ? 'sin conectarla, emites en el portal del SII y anotas el N° aquí' : dte.motivo || undefined,
        href: '#factura-electronica', enlace: 'Factura electrónica (abajo)' },
      { clave: 'ppm', texto: 'PPM (% que te indica tu contador)', listo: (Number(x.ppm_pct) || 0) > 0,
        detalle: (Number(x.ppm_pct) || 0) > 0 ? `${String(x.ppm_pct).replace('.', ',')} %` : undefined, href: '/cotizador/ajustes', enlace: 'Ajustes de cotización' },
      { clave: 'retencion', texto: 'Retención de boletas de honorarios', listo: x.retencion_honorarios !== null && x.retencion_honorarios !== undefined,
        detalle: x.retencion_honorarios !== null && x.retencion_honorarios !== undefined ? `${String(x.retencion_honorarios).replace('.', ',')} %` : undefined, href: '/equipo', enlace: 'Mano de obra' },
    ]);
  }, [porAbono]);
  useEffect(() => { cargar().catch(() => setFallo(true)); }, [cargar]);

  const cambiarFacturacion = async (activa: boolean) => {
    if (!aj) return;
    const pregunta = porAbono
      ? (activa
        ? '¿Activar la facturación? Desde ahora, cada abono que anotes queda «por facturar» en el mes en que llega (Finanzas → Cobranza → Por facturar). El plan de cobro sigue como guía.'
        : '¿Pausar la facturación? Se esconden «Por facturar» y «Documentos». Lo ya emitido no se borra.')
      : (activa
        ? '¿Activar la facturación? Desde ahora, aprobar o terminar un trabajo crea sus cobros en «Facturas» para seguir la OC, la HES y la factura. Los abonos siguen igual.'
        : '¿Pausar la facturación? Aprobar o terminar un trabajo deja de crear cobros en «Facturas». Lo ya creado no se borra.');
    if (!(await confirmar(pregunta))) return;
    setGuardando(true);
    try {
      await cobranzaService.guardarAjustes({ facturacion_activa: activa });
      success(activa ? 'Facturación activa' : 'Facturación en pausa');
      await cargar().catch(() => setFallo(true));
    } catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo cambiar'); }
    finally { setGuardando(false); }
  };

  if (fallo) return <NoCargo titulo="No se pudo cargar «Pasar a empresa formal»" onReintentar={() => { setFallo(false); cargar().catch(() => setFallo(true)); }} />;
  if (!puntos || !aj) return <div className={`skeleton ${s.cargando}`} />;
  const faltan = puntos.filter(p => !p.listo && !p.opcional).length;
  return (
    <section className={`panel-y ${s.panel}`}>
      <div className={s.cabeza}>
        <h2>Pasar a empresa formal</h2>
        <span className={faltan ? s.falta : s.listo}>{faltan ? `Faltan ${faltan}` : 'Todo listo'}</span>
      </div>
      <p className={s.ayuda}>Lo que se necesita para facturar con IVA. Nada cambia solo: cada cosa se completa donde dice, y la facturación se activa con su botón.</p>
      <ul className={s.lista}>
        {puntos.map(p => (
          <li key={p.clave}>
            {p.listo ? <CheckCircle2 size={16} className={s.ok} aria-label="Listo" /> : <CircleDashed size={16} className={s.pendiente} aria-label={p.opcional ? 'Opcional' : 'Falta'} />}
            <span className={s.texto}>{p.texto}{p.detalle && <small>{p.detalle}</small>}</span>
            {p.href && (p.href.startsWith('#')
              ? <a className="btn btn-ghost btn-xs" href={p.href}>{p.enlace}</a>
              : <Link className="btn btn-ghost btn-xs" href={p.href}>{p.enlace}</Link>)}
          </li>
        ))}
        <li>
          {aj.facturacion_activa ? <CheckCircle2 size={16} className={s.ok} aria-label="Activa" /> : <CircleDashed size={16} className={s.pendiente} aria-label="En pausa" />}
          <span className={s.texto}>Facturación<small>{!aj.facturacion_activa ? 'en pausa: solo cobranza con abonos'
            : porAbono ? 'activa: cada abono queda por facturar en el mes en que llega' : 'activa: los cobros del plan caen en «Facturas»'}</small></span>
          <button type="button" className={`btn btn-xs ${aj.facturacion_activa ? 'btn-ghost' : 'btn-primary'}`} disabled={guardando}
            onClick={() => cambiarFacturacion(!aj.facturacion_activa)}>
            {guardando && <Loader2 size={12} className="iv-spin" />} {aj.facturacion_activa ? 'Pausar' : 'Activar la facturación'}</button>
        </li>
      </ul>
    </section>
  );
}
