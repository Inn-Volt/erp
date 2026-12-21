'use client';

/** Seguimiento de una cotización enviada: el mensaje ya redactado por WhatsApp o correo, su enlace, y dejarlo anotado. */

import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Loader2, Mail, MessageCircle } from 'lucide-react';
import { Datos } from '@/components/Piezas';
import { Modal } from '@/components/cotizador/ui';
import { useToast } from '@/hooks/useToast';
import { formatMonto } from '@/lib/cotizador/calculo';
import type { CotizacionDoc } from '@/lib/cotizador/tipos';
import { telefonoWhatsApp } from '@/lib/telefono';
import { cotizacionesService, linkPublico } from '@/services/cotizaciones';
import { datosDe, emisoraPrincipal, empresaService } from '@/services/empresa';
import { firmaVendedor } from '@/services/vendedores';
import type { Vendedor } from '@/types';
import { formatDate, formatFolio } from '@/utils';

export default function SeguirCotizacion({ cot, vendedor, dias, onCerrar, onListo }: {
  cot: CotizacionDoc;
  /** Quién cotizó: firma el mensaje (si no, firma la empresa). */
  vendedor?: Vendedor | null;
  dias: number; onCerrar: () => void; onListo: () => void;
}) {
  const { success, error: toastError } = useToast();
  const [guardando, setGuardando] = useState(false);
  const [empresa, setEmpresa] = useState(() => datosDe(null).nombre);
  useEffect(() => {
    empresaService.emisoras().then(l => { const e = emisoraPrincipal(l); if (e) setEmpresa(datosDe(e).nombre); }).catch(() => {});
  }, []);

  const folio = formatFolio(cot.folio), total = formatMonto(cot.total, cot.moneda);
  const link = cot.token_publico ? linkPublico(cot.token_publico) : '';
  const cli = cot.clientes, hechos = cot.seguimientos || 0;
  const mensaje = `Hola ${cli?.contacto_nombre || cli?.nombre_cliente || ''}, ¿pudiste revisar la cotización ${folio} de ${empresa} por ${total}? `
    + (link ? `La puedes ver y aceptar aquí: ${link} ` : '') + 'Si tienes dudas o quieres ajustar algo, conversemos. ¡Saludos!'
    + (vendedor?.nombre ? `\n— ${firmaVendedor(vendedor, empresa)}${vendedor.telefono ? ` · ${vendedor.telefono}` : ''}` : '');

  const copiar = () => navigator.clipboard.writeText(link).then(() => success('Enlace copiado'), () => toastError('No se pudo copiar el enlace'));
  const anotar = async () => {
    setGuardando(true);
    try { await cotizacionesService.registrarSeguimiento(cot.id, hechos); success('Seguimiento anotado'); onListo(); }
    catch (e) { toastError(e instanceof Error ? e.message : 'No se pudo anotar'); setGuardando(false); }
  };

  return (
    <Modal titulo={`Seguimiento · ${folio}`} onCerrar={onCerrar} ancho={460} pie={
      <button className="btn btn-primary" onClick={anotar} disabled={guardando}>{guardando ? <Loader2 size={14} className="iv-spin" /> : <CheckCircle2 size={14} />} Anotar seguimiento hecho</button>}>
      <Datos filas={[
        ['Cliente', cli?.nombre_cliente || 'Sin cliente'], ['Total', <b key="t">{total}</b>], ['Enviada', cot.enviada_at && formatDate(cot.enviada_at)],
        ['La abrió', cot.vista_at ? `El ${formatDate(cot.vista_at)}` : 'Todavía no'],
        ['Sin respuesta', `Hace ${dias} ${dias === 1 ? 'día' : 'días'}${hechos ? ` · ${hechos} seguimiento${hechos === 1 ? '' : 's'}` : ''}`],
      ]} />
      <div className="flex flex-col gap-2">
        <a className="btn btn-ghost" href={`https://wa.me/${telefonoWhatsApp(cli?.telefono)}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Escribir por WhatsApp</a>
        <a className="btn btn-ghost" href={`mailto:${cli?.email || ''}?subject=${encodeURIComponent(`Cotización ${folio} — ${empresa}`)}&body=${encodeURIComponent(mensaje)}`}><Mail size={15} /> Escribir un correo</a>
        {link && <button className="btn btn-ghost" onClick={copiar}><Copy size={15} /> Copiar el enlace del cliente</button>}
      </div>
      <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>Al anotarlo sale de «Por seguir»; si no responde, vuelve a aparecer en unos días.</p>
    </Modal>
  );
}
