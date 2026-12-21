import { Chip } from '@/components/Piezas';
import { estadoOT } from '@/services/operacion';

/** Etiqueta de color con el estado de una orden de trabajo. */
export default function ChipEstadoOT({ estado }: { estado: string }) {
  const e = estadoOT(estado);
  return <Chip color={e.color}>{e.nombre}</Chip>;
}
