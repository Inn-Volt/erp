import { GRUPOS_DESTINO, type DestinoGasto } from '@/lib/destinoGasto';

/** Las opciones de un <select> de destino, separadas por grupo (trabajos, proyectos, informes, tareas). */
export default function OpcionesDestino({ destinos }: { destinos: DestinoGasto[] }) {
  return GRUPOS_DESTINO.map(g => {
    const deGrupo = destinos.filter(d => d.grupo === g);
    return deGrupo.length > 0 && <optgroup key={g} label={g}>{deGrupo.map(d => <option key={d.valor} value={d.valor}>{d.etiqueta}</option>)}</optgroup>;
  });
}
