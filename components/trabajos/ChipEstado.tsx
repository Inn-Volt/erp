/** Los estados de un trabajo: en qué va, y cómo va contra su presupuesto. */

import { Chip } from '@/components/Piezas';
import { NOMBRE_ESTADO, type EstadoControl } from '@/lib/controlProyecto';
import { estadoTrabajo } from '@/lib/cotizador/tipos';

const COLOR: Record<EstadoControl, string> = { ok: 'var(--success)', alerta: 'var(--warning)', sobre: 'var(--danger)', sin_presupuesto: 'var(--danger)' };

export const ChipEstado = ({ estado }: { estado: EstadoControl }) => <Chip color={COLOR[estado]}>{NOMBRE_ESTADO[estado]}</Chip>;

export function ChipTrabajo({ estado }: { estado?: string | null }) {
  const e = estadoTrabajo(estado);
  return <Chip color={e.color}>{e.nombre}</Chip>;
}
