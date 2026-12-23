/** El portal del cliente (/v/<token>): en qué va su visita, desde que se registra hasta su cotización. */

import { fechaLarga } from '@/lib/informeServicioDoc';
import { formatDate } from '@/utils';

export interface PasoPortal {
  clave: 'datos' | 'firma' | 'visita' | 'cotizacion';
  titulo: string; detalle: string; hecho: boolean;
  /** Donde lo ve el cliente. */
  enlace?: string;
}

export function pasosPortal({ registrada, aceptada, porFirmar, visita, cotizacion }: {
  /** Cuándo se registró y cuándo firmó. */
  registrada: string; aceptada: string | null;
  /** Todavía puede firmar: ni venció ni se anuló. */
  porFirmar: boolean;
  /** La última visita agendada de su solicitud (sin las canceladas). */
  visita: { fecha: string; hora_inicio: string | null; estado: string } | null;
  /** La última cotización que se le envió. */
  cotizacion: { token_publico: string; estado: 'Enviada' | 'Aprobada' } | null;
}): PasoPortal[] {
  const realizada = visita?.estado === 'Realizada';
  const pasos: (PasoPortal | false)[] = [
    { clave: 'datos', titulo: 'Tus datos', detalle: `Registrados el ${formatDate(registrada)}`, hecho: true },
    (!!aceptada || porFirmar) && { clave: 'firma', titulo: 'Tu firma', detalle: aceptada ? `Firmaste la propuesta el ${formatDate(aceptada)}` : 'Firma la propuesta para confirmar la visita', hecho: !!aceptada },
    // Si se cotizó sin ir, la visita no se espera.
    (!!visita || !cotizacion) && { clave: 'visita', titulo: 'La visita', hecho: realizada, detalle: !visita ? 'Te contactaremos para coordinar el día y la hora'
      : realizada ? `Realizada el ${formatDate(visita.fecha)}`
      : `Agendada para el ${fechaLarga(visita.fecha, true)}${visita.hora_inicio ? `, a las ${visita.hora_inicio.slice(0, 5)}` : ''}` },
    { clave: 'cotizacion', titulo: 'Tu cotización', hecho: !!cotizacion, ...(cotizacion ? { enlace: `/c/${cotizacion.token_publico}` } : {}),
      detalle: !cotizacion ? 'Te la enviaremos después de la visita' : cotizacion.estado === 'Aprobada' ? 'Aprobada' : 'Lista para que la revises' },
  ];
  return pasos.filter(p => p !== false);
}
