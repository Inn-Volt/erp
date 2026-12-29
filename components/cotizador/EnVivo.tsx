'use client';

/**
 * Una cotización entre varios (hooks/useEnVivo.ts), en la pantalla: quiénes están, en qué parte está
 * cada uno (la zona con ese `data-vivo` lleva su color y su nombre) y un destello en lo que otro cambió.
 */

import { UserPlus } from 'lucide-react';
import type { EnVivo } from '@/hooks/useEnVivo';
import { lugarDe, type Cambio } from '@/lib/cotizador/enVivo';
import { MenuAcciones, opcionMenu } from './ui';
import s from './EnVivo.module.css';

const iniciales = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
const juntos = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} y ${n.at(-1)}`);
const color = (c: number) => `var(--vivo-${c})`;

export function PersonasEnVivo({ vivo, equipo, onInvitar, onCopiar }: {
  vivo: EnVivo;
  /** A quién se puede invitar; null si no se puede (solo se invita a un borrador). */
  equipo: { id: string; nombre: string }[] | null;
  onInvitar: (id: string, nombre: string) => void;
  onCopiar: () => void;
}) {
  if (!vivo.disponible || vivo.conectado === null) return null;
  // Una vez cada uno, aunque la tenga abierta en el computador y en el celular.
  const personas = vivo.personas.filter((p, i, todas) => todas.findIndex(x => x.usuario === p.usuario) === i);
  const faltan = equipo?.filter(u => !personas.some(p => p.usuario === u.id));
  return (
    <div className={s.quienes}>
      <span role="status" className={s.estado}>
        {!vivo.conectado ? <span className={s.texto}>Reconectando… lo que escribas se junta al volver</span>
          : personas.length > 0 && <>
            <span className={s.punto} aria-hidden />
            {personas.slice(0, 5).map(p => <span key={p.id} className={s.persona} style={{ background: color(p.color) }} title={p.nombre} aria-hidden>{iniciales(p.nombre)}</span>)}
            <span className={s.texto}><b>En vivo</b> con {juntos(personas.map(p => (p.nombre.startsWith('Tú') ? 'tu otra ventana' : p.nombre.split(' ')[0])))}</span>
          </>}
      </span>
      {faltan && (
        <MenuAcciones etiqueta="Invitar a editarla contigo" ancho={260} boton={<><UserPlus size={14} /> Invitar</>}>
          {cerrar => <>
            <p className={s.ayuda}>Cada uno ve al instante lo que cambia el otro.{faltan.length > 0 && ' Le llega un aviso con el enlace.'}</p>
            {faltan.map(u => <button key={u.id} type="button" style={opcionMenu} onClick={() => { cerrar(); onInvitar(u.id, u.nombre); }}>{u.nombre}</button>)}
            <button type="button" style={{ ...opcionMenu, borderTop: '1px solid var(--border2)' }} onClick={() => { cerrar(); onCopiar(); }}>Copiar el enlace para el equipo</button>
          </>}
        </MenuAcciones>
      )}
    </div>
  );
}

/** El color y el nombre de cada uno en la zona donde está. Va por CSS: así ninguna tarjeta se vuelve a dibujar. */
export function MarcasEnVivo({ vivo }: { vivo: EnVivo }) {
  const zonas = new Map<string, EnVivo['personas']>();
  for (const m of vivo.marcas) zonas.set(m.lugar, [...(zonas.get(m.lugar) || []), m.persona]);
  if (!zonas.size) return null;
  return (
    <style>{[...zonas].map(([lugar, quienes]) => {
      const zona = `[data-vivo=${JSON.stringify(lugar)}]`;
      return `${zona}{outline:2px solid ${color(quienes[0].color)};outline-offset:2px;border-radius:8px;position:relative}
${zona}::after{content:${JSON.stringify(juntos(quienes.map(p => p.nombre)))};background:${color(quienes[0].color)};position:absolute;top:-10px;right:64px;z-index:3;padding:1px 8px;border-radius:999px;color:#fff;font-size:var(--fs-xs);font-weight:700;line-height:1.5;pointer-events:none}`;
    }).join('\n')}</style>
  );
}

/** Marca un momento lo que acaba de cambiar otro (un cambio grande, como una plantilla, no: sería toda la pantalla). */
export function destellar(cambios: Cambio[]) {
  const lugares = [...new Set(cambios.map(c => lugarDe(c.k)))].filter((x): x is string => !!x);
  if (!lugares.length || lugares.length > 12 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  requestAnimationFrame(() => lugares.forEach(l =>
    document.querySelector(`[data-vivo=${JSON.stringify(l)}]`)?.animate([{ backgroundColor: 'var(--y-soft)' }, {}], { duration: 1400, easing: 'ease-out' })));
}
